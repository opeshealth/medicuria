# Consent and privacy

**State on 24 December 2026:** built; not accepted. Step by step: [workflow page](../../workflows/21-privacy-and-activity-log.md). All modules: [module table](README.md).

## What it is for

Records consent and other legal authority for care and disclosure, enforces restrictions and handles privacy requests and retention.

## Who uses it

- The privacy and audit officer and the records office. Reception records consent for care.
- Jobs with its pages in their menu: Medical records officer, Privacy and audit officer.
- A person sees only what their job and rights allow. The server checks this at every request.

## How the work goes

- Reception records consent for care at the desk. It counts at once (`privacy.careConsentApproval` = `AT_DESK`). A second and third person is a setting.
- In an emergency, or when the patient cannot answer, care goes on for 72 hours (`privacy.careConsentEmergencyHours`) and consent is collected later.
- A patient who refuses is still cared for: the doctor is told and is not stopped.
- A parent or guardian signs for a child.
- A restriction set by the patient works at once.
- A request for a copy, a correction or an erasure opens a case with a date. Retention lists are prepared as drafts.
- The release of a legal hold and an erasure always need two people.
- Printed here: consent copy.

## Screens

Main pages:

| Screen | Address | What it holds | Main action |
|---|---|---|---|
| Consent and privacy overview | `/workforce/privacy/consent-and-privacy-overview` | Directives, legal basis metadata, purpose, recipients, proxies, expiry and restrictions | Open directive |
| Consent directive capture | `/workforce/privacy/consent-directive-capture` | Subject, scope, purpose, recipient, dates, evidence, interpreter and withdrawal information | Submit directive |
| Consent verification and revocation | `/workforce/privacy/consent-verification-and-revocation` | Authority evidence, active scope, conflicts, proposed revocation and consequences | Record directive decision |
| Disclosure request review | `/workforce/privacy/disclosure-request-review` | Requester, requested records, purpose, authority, redactions, approvals and expiry | Authorize scoped disclosure |
| Privacy requests and incidents | `/workforce/privacy/privacy-requests-and-incidents` | Access or correction requests, complaints, deadlines, incidents and accountable owner | Open privacy case |

Other pages in the menus: Data erasure requests.

## Settings

14 settings, from the settings register.

| Setting | Meaning | Default | Changed |
|---|---|---|---|
| `m32.consentFollowup.dueHours` | Hours after registration before a pending consent ("Not possible now") is due | `24` | on a page |
| `m32.evidence.issuers` | Authorities accepted as issuers of consent and privacy attestations | `[]` | on a page |
| `m32.evidence.maxValidityDays` | Longest validity of issued consent and privacy attestations (days) | none (the hospital enters it) | on a page |
| `m32.retentionPolicies` | Record retention policies | none (the hospital enters it) | on a page |
| `privacy.careConsentApproval` | How consent for care counts: at the desk at once (AT_DESK), or after a second and a third person approve it (SECOND_PERSON) | `AT_DESK` | on a page |
| `privacy.careConsentEmergencyHours` | Hours of care allowed while consent is not possible (emergency or unable to answer) | `72` | on a page |
| `privacy.careConsentRequired` | A patient's record opens only once consent for care is recorded | off | on a page |
| `privacy.careConsentValidDays` | Days a consent for care stays valid | `365` | on a page |
| `privacy.caseDueDays` | Days to answer a patient's privacy request | `30` | on a page |
| `privacy.clinicalConsentCheck` | Ask the privacy service before each chart, triage or encounter request | off | at installation |
| `privacy.guardianUnderAge` | Below this age a consent is given by a named parent or guardian (0: not asked) | `18` | on a page |
| `privacy.noticeText` | The hospital's own privacy notice, in English and French | empty | at installation |
| `restrictedRecords.askReason` | Ask for a reason when a marked record is opened | on | on a page |
| `restrictedRecords.reasonHours` | Hours one reason lasts for a marked record | `12` | on a page |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: privacy-core. Contract: 3 files, 53 operations.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (17, in the database of privacy-core, schema `medicuria_privacy`): every table.
- Sends: own outbox, only counted by analytics-feed; consent is asked through privacy-client.
- Receives: consent follow-ups from M03; copy requests from M18.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Reception (M01) sends consent still to be collected. The portal (M18) sends requests for copies.
- Referrals (M16) and catering (M26) ask here before sharing.
- Who opened a record is shown by audit (M34).

## Not built or not proven

- Consent texts, retention times and the privacy notice have no legal approval from this project. The hospital approves its own.
- The privacy notice text is given at installation (`privacy.noticeText`).
- None of the 43 acceptance items of this module is accepted. Automatic tests on GitHub use fictional data; they are not hospital approval.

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
