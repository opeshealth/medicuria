# Consent and privacy

**State:** Built; not accepted. Checked against the code on 23 December 2026. How the work goes, step by step: [workflow page](../../workflows/21-privacy-and-activity-log.md). All modules: [module table](README.md).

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

Made from the settings register on 23 December 2026 (14 settings). "On screen: No" means the value works but only the installer or a developer can change it today. How settings work: [04-configuration.md](../04-configuration.md).

| Setting key | Meaning | Default | On screen |
|---|---|---|---|
| `m32.consentFollowup.dueHours` | Hours after registration before a pending consent ("Not possible now") is due | `24` | Yes |
| `m32.evidence.issuers` | Authorities accepted as issuers of consent and privacy attestations | `[]` | Yes |
| `m32.evidence.maxValidityDays` | Longest validity of issued consent and privacy attestations (days) | none (entered by the hospital) | Yes |
| `m32.retentionPolicies` | Record retention policies | none (entered by the hospital) | Yes |
| `privacy.careConsentApproval` | How consent for care counts: at the desk at once (AT_DESK), or after a second and a third person approve it (SECOND_PERSON) | `AT_DESK` | Yes |
| `privacy.careConsentEmergencyHours` | Hours of care allowed while consent is not possible (emergency or unable to answer) | `72` | Yes |
| `privacy.careConsentRequired` | A patient's record opens only once consent for care is recorded | Off | Yes |
| `privacy.careConsentValidDays` | Days a consent for care stays valid | `365` | Yes |
| `privacy.caseDueDays` | Days to answer a patient's privacy request | `30` | Yes |
| `privacy.clinicalConsentCheck` | Ask the privacy service before each chart, triage or encounter request | Off | No |
| `privacy.guardianUnderAge` | Below this age a consent is given by a named parent or guardian (0: not asked) | `18` | Yes |
| `privacy.noticeText` | The hospital's own privacy notice, in English and French | empty | No |
| `restrictedRecords.askReason` | Ask for a reason when a marked record is opened | On | Yes |
| `restrictedRecords.reasonHours` | Hours one reason lasts for a marked record | `12` | Yes |

Rules found in the code on 13 December, with the setting name proposed then. The register above is right where the two differ. A proposed name that is not in the register does not exist as a setting.

| Rule | Proposed setting | Proposed default | On 13 December | Reason |
|---|---|---|---|---|
| A consent directive or privacy policy verified and activated by different people (three staff today) | `workflowRules.privacy.consent_activation_second_person` | Off | hardcoded | Today a same-day patient has no active consent, so the doctor's chart read is refused. |
| A disclosure reviewed by a second person | `workflowRules.privacy.disclosure_review_second_person` | On | hardcoded | Privacy. |
| A privacy case closed by a second person | `workflowRules.privacy.case_closure_second_person` | On | hardcoded | Privacy. |

Also applies: the cross-module configuration-approval settings and the fixed rules in [04-configuration.md](../04-configuration.md).

## Safety

- Hazards this module helps control (architecture hazard register): Unauthorized disclosure.
- Server-side permission checks, row-level security, same-transaction audit and outbox, as in [01-architecture.md](../01-architecture.md).

## Current state

- Service: privacy-core. Contract: 3 files, 53 operations, 27 with a described answer.
- Acceptance: 0 of 43 items in `registers/acceptance/modules/consent-and-privacy.json` are verified. Engineering accepted: no.

## Known gaps (noted on 13 December, not all checked again)

The gaps noted on 13 December are closed in the code. Open points of the whole platform: [not built, not proven](../12-not-built-not-proven.md).

## Open decisions for the owner

- How consent for care is recorded at registration for same-day patients (for example implied consent recorded by the receptionist), so the doctor can read the chart.

## Traceability

| Item | Values |
|---|---|
| Module ID | M32 |
| File stem | consent-and-privacy |
| Issue #71 gate | not gated |
| Contracts (`contracts/openapi/`) | `medicuria-clinical-restricted-records-v1.json`, `medicuria-m32-privacy-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json` |
| Screens | M32-S01, M32-S02, M32-S03, M32-S04, M32-S05 |
| Requirement IDs (`registers/acceptance/specifications/consent-and-privacy.json`) | M32-SPEC-LIFECYCLE, M32-UX-PERSONAS, M32-UX-WORKFLOW, M32-S01-FIELDS, M32-S01-ACTION, M32-S02-FIELDS, M32-S02-ACTION, M32-S03-FIELDS, M32-S03-ACTION, M32-S04-FIELDS, M32-S04-ACTION, M32-S05-FIELDS, M32-S05-ACTION, M32-FLOW-W13, M32-PRINT-P12, M32-SAFETY-H07, M32-UX01, M32-UX02, M32-UX03, M32-UX04, M32-UX05, M32-UX06, M32-UX07, M32-UX08, M32-UX09, M32-UX10 |
| Platform items (`registers/acceptance/specifications/platform.json`) | PLATFORM-P12, PLATFORM-H07 |
| Other acceptance items (`registers/acceptance/modules/consent-and-privacy.json`) | M32-LIFECYCLE, M32-GATE-FUNCTIONAL, M32-GATE-API, M32-GATE-DATABASE, M32-GATE-WEB, M32-GATE-NATIVE, M32-GATE-SECURITY, M32-GATE-RELIABILITY, M32-GATE-INTEGRATION, M32-GATE-REPORTS, M32-GATE-OPERATIONS, M32-GATE-CLINICAL |
