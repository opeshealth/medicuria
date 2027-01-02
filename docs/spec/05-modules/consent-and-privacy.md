# Consent and privacy

**Stage: 3 Checked.** Reception records consent for care, and the privacy officer takes a patient's request from opening to answer.  
**Next step to the following stage:** a receptionist records consent for five patients, one of them a child, and the privacy officer answers one request, without help.  
**Needed on the first days of the hospital (reception, cashier, triage, doctor):** yes, for consent at reception. The privacy office itself: after the first week.

Step by step: [workflow page](../../workflows/21-privacy-and-activity-log.md). All modules: [module table](README.md).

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
- An erasure always needs two people: it cannot be undone. A disclosure and the release of a legal hold need two people unless the hospital chose otherwise (`disclosure_review_needs_second_person`, `hold_release_needs_second_person`).
- An approved erasure does not delete clinical data by itself. The department does it and records the proof.
- Printed here: consent copy.

## Pages

| Page | Address |
|---|---|
| Consent and privacy overview | `/workforce/privacy/consent-and-privacy-overview` |
| Consent directive capture | `/workforce/privacy/consent-directive-capture` |
| Consent verification and revocation | `/workforce/privacy/consent-verification-and-revocation` |
| Disclosure request review | `/workforce/privacy/disclosure-request-review` |
| Privacy requests and incidents | `/workforce/privacy/privacy-requests-and-incidents` |

Other pages in the menus: Data erasure requests.

## Settings

22 settings, from the settings register. One is a list and is not in the table: record retention policies (`m32.retentionPolicies`). Chosen at installation: `privacy.clinicalConsentCheck`. The others are changed on a page.

| Setting | Meaning | Default |
|---|---|---|
| `case_closing_needs_second_person` | A patient's privacy request is answered by another person than the one who opened it (if not, the same person may) | `1` |
| `consent_steps_need_second_person` | A consent taken outside the desk is verified and activated by other people than the one who recorded it (if not, the same person may) | `1` |
| `evidence_issue_needs_second_person` | A proof for somebody outside is issued by another person than the one who asked for it (if not, the same person may) | `1` |
| `evidence_settings_need_second_person` | The rules for issuing proofs are approved by another person than the one who proposed them (if not, the same person may) | `1` |
| `hold_release_needs_second_person` | A legal hold is ended by another person than the one who placed it (if not, the same person may) | `1` |
| `m32.consentFollowup.dueHours` | Hours after registration before a pending consent ("Not possible now") is due | `24` |
| `m32.evidence.issuers` | Authorities accepted as issuers of consent and privacy attestations | empty list |
| `m32.evidence.maxValidityDays` | Longest validity of issued consent and privacy attestations (days) | none (the hospital enters it) |
| `privacy.careConsentApproval` | When a patient's consent for care counts | `AT_DESK` |
| `privacy.careConsentEmergencyHours` | Hours of care allowed while consent is not possible (emergency or unable to answer) | `72` |
| `privacy.careConsentRequired` | A patient's record opens only once consent for care is recorded | off |
| `privacy.careConsentValidDays` | Days a consent for care stays valid | `365` |
| `privacy.caseDueDays` | Days to answer a patient's privacy request | `30` |
| `privacy.clinicalConsentCheck` | Ask the privacy service before each chart, triage or encounter request | off |
| `privacy.guardianUnderAge` | Below this age a consent is given by a named parent or guardian (0: not asked) | `18` |
| `privacy.noticeText` | The hospital's own privacy notice, in English | empty |
| `privacy.noticeTextFr` | The hospital's own privacy notice, in French | empty |
| `restrictedRecords.askReason` | Ask for a reason when a marked record is opened | on |
| `restrictedRecords.reasonHours` | Hours one reason lasts for a marked record | `12` |
| `disclosure_review_needs_second_person` | A request to share a patient's data is decided by another person than the one who asked (if not, the same person may) | `1` |
| `retention_policy_needs_second_person` | A keeping period is put in force by another person than the one who wrote it (if not, the same person may) | `1` |

How settings work: [configuration](../04-configuration.md).

## Connections

- Service: privacy-core.
<!-- BEGIN FROM MODULE-MAP -->
- Tables (in the database of privacy-core, schema `medicuria_privacy`): every table.
- Sends: own outbox, only counted by analytics-feed; consent is asked through privacy-client.
- Receives: consent follow-ups from M03; copy requests from M18.
- Code, web folders and first tests: [module map](../../architecture/MODULE-MAP.md).
<!-- END FROM MODULE-MAP -->
- Reception (M01) sends consent still to be collected. The portal (M18) sends requests for copies.
- Referrals (M16) and catering (M26) ask here before sharing.
- Who opened a record is shown by audit (M34).

## Done when

- [ ] Reception records consent for care of an adult, and of a child through a parent or guardian.
- [ ] A consent that could not be taken appears in the follow-up list and is completed later.
- [ ] A patient who refuses is still cared for, and the doctor sees the refusal.
- [ ] The privacy officer opens a request for a copy, answers it before its date and closes it.
- [ ] The consent copy is printed and is right, in French and in English.
- [ ] Refused, really: a job without the right opening a privacy request, and one person alone carrying out an erasure.
- [ ] A marked record asks the reader for a reason, and the reason is in the activity log.

## Not built or not proven

- Consent texts, retention times and the privacy notice have no legal approval from this project. The hospital approves its own.
- The hospital writes its own privacy notice on a page, in both languages (`privacy.noticeText`, `privacy.noticeTextFr`). Until then a neutral standard text shows.

## Files

| Contracts (`contracts/openapi/`) | `medicuria-clinical-restricted-records-v1.json`, `medicuria-m32-privacy-v1.yaml`, `medicuria-operations-evidence-issuance-v1.json` |
|---|---|
| Module number | M32 |
