# Medicuria API

This is the front page of the Medicuria API documentation. It is written for a hospital IT team and for developers who will connect another system to Medicuria.

Written on 12 December 2026. The parts between `BEGIN GENERATED` and `END GENERATED` comments are produced by `python tools/render_api_reference.py` from the contract files. Do not edit those parts by hand.

## The starting point

The owner's rule for the API is: start with accurate documentation, examples and a synthetic sandbox. Partner onboarding and SDKs come after the internal contracts work. A mock, a hardcoded status or a generated specification does not count as a working feature.

This folder is that starting point. It holds three pages:

| Page | What it is |
|---|---|
| [README.md](README.md) | This page: what is covered, the rules, and the limits. |
| [triage-to-consultation.md](triage-to-consultation.md) | The reference of the one workflow that has a verified contract. Generated from the contract. |
| [SANDBOX.md](SANDBOX.md) | How to start the test stack, sign in, follow the workflow call by call, and what an outside client cannot do today. |

## What is contract-backed today

One workflow: a patient arrives at triage, the nurse signs the assessment and sends the patient to a doctor, the patient appears in the doctor's queue, the doctor calls the patient, starts the consultation, writes a note and finishes.

<!-- BEGIN GENERATED: contract -->
Contract file: [`contracts/openapi/medicuria-triage-to-consultation-v1.json`](../../contracts/openapi/medicuria-triage-to-consultation-v1.json). Contract version 1.10.0, OpenAPI 3.1.0, 19 operations. Reference page: [triage-to-consultation.md](triage-to-consultation.md).
<!-- END GENERATED: contract -->

"Contract-backed" has a precise meaning here:

1. The contract is written by hand in OpenAPI 3.1. It describes the service as it behaves, including its inconsistencies. It is not generated from the code.
2. `tests/test_triage_to_consultation_contract.py` compares the contract with the Java handler sources: paths, methods, refusal codes, lists of values and permissions. When a pinned source line changes, the test fails until the contract is corrected. This is a static test. It does not start the service.
3. `tools/validate_recorded_http.py` checks exchanges recorded from a running service against the contract: an undocumented status, code or member fails. The tool has a self-test.
4. `tests/m03_triage_to_consultation.browser.cjs` runs the whole workflow on the test stack in a signed-in browser, records the exchanges and gives them to that tool. The workflow `.github/workflows/m03-triage-to-consultation.yml` runs it.
5. `tests/test_api_reference_current.py` checks that the reference page matches the contract and that every example in these pages validates against the contract's schemas.

Limits you should know:

- The journey of point 4 records in the browser, from the web application's routes. A line counts for the contract only when the web route hands the service's answer through unchanged. It does not cover every operation, and it cannot see the service's response headers. [SANDBOX.md](SANDBOX.md) gives the details.
- This page reports no result of a run of that journey. Run it on your own computer: [SANDBOX.md](SANDBOX.md).
- Today the only caller of the service is the Medicuria web application's own server. No outside client has called these operations. [SANDBOX.md](SANDBOX.md) explains why.
- A passing test is engineering evidence. It is not clinical acceptance and it is not approval for use in a hospital.

## What is not contract-backed yet

The files below also sit in `contracts/openapi`. Some have their own tests against source code. None has been checked against recorded exchanges of a running service, and none is documented in this folder. Treat each one as a design document until it is brought to the standard of the workflow above. The folder's own note is [`contracts/openapi/README.md`](../../contracts/openapi/README.md).

<!-- BEGIN GENERATED: contracts -->
140 other contract files are in `contracts/openapi`: 140 written as OpenAPI 3.1.0.

| File | OpenAPI | Contract version |
|---|---|---|
| [`medicuria-appointments-quarantine.yaml`](../../contracts/openapi/medicuria-appointments-quarantine.yaml) | 3.1.0 | 0.30.0-quarantine |
| [`medicuria-clinical-death-confirmations-v1.json`](../../contracts/openapi/medicuria-clinical-death-confirmations-v1.json) | 3.1.0 | 1.2.0 |
| [`medicuria-clinical-former-records-v1.json`](../../contracts/openapi/medicuria-clinical-former-records-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-clinical-hand-offs-v1.json`](../../contracts/openapi/medicuria-clinical-hand-offs-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-clinical-order-search-v1.json`](../../contracts/openapi/medicuria-clinical-order-search-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-clinical-portal-consent-events-v1.yaml`](../../contracts/openapi/medicuria-clinical-portal-consent-events-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-clinical-restricted-records-v1.json`](../../contracts/openapi/medicuria-clinical-restricted-records-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-clinical-staff-session-v1.json`](../../contracts/openapi/medicuria-clinical-staff-session-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-clinical-workflow-rules-v1.json`](../../contracts/openapi/medicuria-clinical-workflow-rules-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-consultation-point-places-v1.json`](../../contracts/openapi/medicuria-consultation-point-places-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-director-governance-v1.yaml`](../../contracts/openapi/medicuria-director-governance-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-foundation.yaml`](../../contracts/openapi/medicuria-foundation.yaml) | 3.1.0 | 0.2.0-draft |
| [`medicuria-incidents-v1.json`](../../contracts/openapi/medicuria-incidents-v1.json) | 3.1.0 | 1.3.0 |
| [`medicuria-insurance-registers-v1.yaml`](../../contracts/openapi/medicuria-insurance-registers-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-loopback-read-boundary.yaml`](../../contracts/openapi/medicuria-loopback-read-boundary.yaml) | 3.1.0 | 0.8.0-preintegration |
| [`medicuria-m01-identity-extensions-fail-closed-v1.json`](../../contracts/openapi/medicuria-m01-identity-extensions-fail-closed-v1.json) | 3.1.0 | 0.2.0 |
| [`medicuria-m01-patient-attributes-v1.json`](../../contracts/openapi/medicuria-m01-patient-attributes-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m01-patient-registry-v1.json`](../../contracts/openapi/medicuria-m01-patient-registry-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m02-follow-ups-v1.yaml`](../../contracts/openapi/medicuria-m02-follow-ups-v1.yaml) | 3.1.0 | 1.2.0 |
| [`medicuria-m02-scheduling-v1.yaml`](../../contracts/openapi/medicuria-m02-scheduling-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m03-acuity-policy-v1.yaml`](../../contracts/openapi/medicuria-m03-acuity-policy-v1.yaml) | 3.1.0 | 0.1.0 |
| [`medicuria-m03-arrival-identify-v1.yaml`](../../contracts/openapi/medicuria-m03-arrival-identify-v1.yaml) | 3.1.0 | 1.6.0 |
| [`medicuria-m03-doctor-home-v1.json`](../../contracts/openapi/medicuria-m03-doctor-home-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-m03-emergency-case-events-v1.yaml`](../../contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml) | 3.1.0 | 1.3.0 |
| [`medicuria-m03-emergency-intake-v1.yaml`](../../contracts/openapi/medicuria-m03-emergency-intake-v1.yaml) | 3.1.0 | 0.1.0 |
| [`medicuria-m03-emergency-pre-alerts-v1.yaml`](../../contracts/openapi/medicuria-m03-emergency-pre-alerts-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m03-emergency-resuscitation-v1.yaml`](../../contracts/openapi/medicuria-m03-emergency-resuscitation-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-m03-emergency-shift-handover-v1.yaml`](../../contracts/openapi/medicuria-m03-emergency-shift-handover-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m03-queue-annotations-v1.yaml`](../../contracts/openapi/medicuria-m03-queue-annotations-v1.yaml) | 3.1.0 | 0.1.0 |
| [`medicuria-m03-triage-restricted-v1.yaml`](../../contracts/openapi/medicuria-m03-triage-restricted-v1.yaml) | 3.1.0 | 0.58.0 |
| [`medicuria-m04-adt-workflow-v1.json`](../../contracts/openapi/medicuria-m04-adt-workflow-v1.json) | 3.1.0 | 1.2.0 |
| [`medicuria-m04-bed-occupancy-v1.json`](../../contracts/openapi/medicuria-m04-bed-occupancy-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m04-encounter-worklist-v1.json`](../../contracts/openapi/medicuria-m04-encounter-worklist-v1.json) | 3.1.0 | 1.2.0 |
| [`medicuria-m04-transfer-details-v1.json`](../../contracts/openapi/medicuria-m04-transfer-details-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m040506-restricted-v1.json`](../../contracts/openapi/medicuria-m040506-restricted-v1.json) | 3.1.0 | 0.63.0 |
| [`medicuria-m05-attachments-authority-v1.json`](../../contracts/openapi/medicuria-m05-attachments-authority-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m05-consultation-summary-v1.json`](../../contracts/openapi/medicuria-m05-consultation-summary-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-m05-diagnoses-v1.json`](../../contracts/openapi/medicuria-m05-diagnoses-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m05-doctor-desk-v1.json`](../../contracts/openapi/medicuria-m05-doctor-desk-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m05-note-signature-worklist-v1.json`](../../contracts/openapi/medicuria-m05-note-signature-worklist-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-m05-patient-calls-v1.json`](../../contracts/openapi/medicuria-m05-patient-calls-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m05-practitioner-registry-v1.json`](../../contracts/openapi/medicuria-m05-practitioner-registry-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m06-observation-governance-v1.json`](../../contracts/openapi/medicuria-m06-observation-governance-v1.json) | 3.1.0 | 0.1.0 |
| [`medicuria-m07-allergies-v1.json`](../../contracts/openapi/medicuria-m07-allergies-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-m08-medication-v1.json`](../../contracts/openapi/medicuria-m08-medication-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m08-pharmacy-prescription-v1.yaml`](../../contracts/openapi/medicuria-m08-pharmacy-prescription-v1.yaml) | 3.1.0 | 1.2.0 |
| [`medicuria-m09-medication-administration-v1.json`](../../contracts/openapi/medicuria-m09-medication-administration-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m10-nursing-v1.json`](../../contracts/openapi/medicuria-m10-nursing-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m11-laboratory-v1.json`](../../contracts/openapi/medicuria-m11-laboratory-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m12-imaging-v1.json`](../../contracts/openapi/medicuria-m12-imaging-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m13-pharmacy-admin-requests-v1.yaml`](../../contracts/openapi/medicuria-m13-pharmacy-admin-requests-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m13-pharmacy-counter-sales-v1.yaml`](../../contracts/openapi/medicuria-m13-pharmacy-counter-sales-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-m13-pharmacy-department-supplies-v1.yaml`](../../contracts/openapi/medicuria-m13-pharmacy-department-supplies-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m13-pharmacy-medicine-reference-v1.yaml`](../../contracts/openapi/medicuria-m13-pharmacy-medicine-reference-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m13-pharmacy-order-deliveries-v1.yaml`](../../contracts/openapi/medicuria-m13-pharmacy-order-deliveries-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m13-pharmacy-supplier-follow-up-v1.yaml`](../../contracts/openapi/medicuria-m13-pharmacy-supplier-follow-up-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m13-pharmacy-v1.json`](../../contracts/openapi/medicuria-m13-pharmacy-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m14-case-records-v1.json`](../../contracts/openapi/medicuria-m14-case-records-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m14-cases-list-v1.json`](../../contracts/openapi/medicuria-m14-cases-list-v1.json) | 3.1.0 | 1.3.0 |
| [`medicuria-m14-cssd-v1.json`](../../contracts/openapi/medicuria-m14-cssd-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m14-drawn-rules-v1.json`](../../contracts/openapi/medicuria-m14-drawn-rules-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m14-periop-v1.json`](../../contracts/openapi/medicuria-m14-periop-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m14-recovery-handover-v1.json`](../../contracts/openapi/medicuria-m14-recovery-handover-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m14-ward-links-v1.json`](../../contracts/openapi/medicuria-m14-ward-links-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m16-referrals-v1.yaml`](../../contracts/openapi/medicuria-m16-referrals-v1.yaml) | 3.1.0 | 1.2.0 |
| [`medicuria-m18-portal-accounts-v1.yaml`](../../contracts/openapi/medicuria-m18-portal-accounts-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m18-portal-admin-v1.yaml`](../../contracts/openapi/medicuria-m18-portal-admin-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m18-portal-care-family-v1.yaml`](../../contracts/openapi/medicuria-m18-portal-care-family-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m18-portal-death-marks-v1.yaml`](../../contracts/openapi/medicuria-m18-portal-death-marks-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m18-portal-releases-v1.yaml`](../../contracts/openapi/medicuria-m18-portal-releases-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m20-insurance-v1.json`](../../contracts/openapi/medicuria-m20-insurance-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-m21-procurement-code-governance-routes-v1.json`](../../contracts/openapi/medicuria-m21-procurement-code-governance-routes-v1.json) | 3.1.0 | 0.1.0-route-parity |
| [`medicuria-m21-procurement-ext-routes-v1.json`](../../contracts/openapi/medicuria-m21-procurement-ext-routes-v1.json) | 3.1.0 | 0.1.0-route-parity |
| [`medicuria-m21-procurement-governance-routes-v1.json`](../../contracts/openapi/medicuria-m21-procurement-governance-routes-v1.json) | 3.1.0 | 0.1.0-route-parity |
| [`medicuria-m21-procurement-routes-v1.json`](../../contracts/openapi/medicuria-m21-procurement-routes-v1.json) | 3.1.0 | 0.1.0-route-parity |
| [`medicuria-m23-maintenance-v1.yaml`](../../contracts/openapi/medicuria-m23-maintenance-v1.yaml) | 3.1.0 | 1.0.0-draft |
| [`medicuria-m24-hr-v1.yaml`](../../contracts/openapi/medicuria-m24-hr-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m24-leaving-v1.yaml`](../../contracts/openapi/medicuria-m24-leaving-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m24-self-requests-v1.json`](../../contracts/openapi/medicuria-m24-self-requests-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-m24-staff-removal-v1.yaml`](../../contracts/openapi/medicuria-m24-staff-removal-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-m24-stand-in-v1.yaml`](../../contracts/openapi/medicuria-m24-stand-in-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m26-nutrition-v1.yaml`](../../contracts/openapi/medicuria-m26-nutrition-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-m27-mortuary-registers-v1.yaml`](../../contracts/openapi/medicuria-m27-mortuary-registers-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m27-mortuary-v1.yaml`](../../contracts/openapi/medicuria-m27-mortuary-v1.yaml) | 3.1.0 | 1.0.0-draft |
| [`medicuria-m28-analytics-v1.yaml`](../../contracts/openapi/medicuria-m28-analytics-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m29-casualty-history-v1.yaml`](../../contracts/openapi/medicuria-m29-casualty-history-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m29-emergency-status-v1.yaml`](../../contracts/openapi/medicuria-m29-emergency-status-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m29-public-hospital-identity-v1.yaml`](../../contracts/openapi/medicuria-m29-public-hospital-identity-v1.yaml) | 3.1.0 | 1.2.0 |
| [`medicuria-m30-content-v1.yaml`](../../contracts/openapi/medicuria-m30-content-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m31-portal-documents-v1.yaml`](../../contracts/openapi/medicuria-m31-portal-documents-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m32-privacy-v1.yaml`](../../contracts/openapi/medicuria-m32-privacy-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m34-audit-v1.yaml`](../../contracts/openapi/medicuria-m34-audit-v1.yaml) | 3.1.0 | 1.2.0 |
| [`medicuria-m35-integrations-v1.yaml`](../../contracts/openapi/medicuria-m35-integrations-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-m37-notification-delivery-v1.json`](../../contracts/openapi/medicuria-m37-notification-delivery-v1.json) | 3.1.0 | 1.0.0-m37 |
| [`medicuria-m37-portal-consent-feed-v1.yaml`](../../contracts/openapi/medicuria-m37-portal-consent-feed-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m38-offline-v1.yaml`](../../contracts/openapi/medicuria-m38-offline-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m39-fleet-v1.yaml`](../../contracts/openapi/medicuria-m39-fleet-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m40-reliability-v1.yaml`](../../contracts/openapi/medicuria-m40-reliability-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-m40-support-requests-v1.json`](../../contracts/openapi/medicuria-m40-support-requests-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-maternity-v1.json`](../../contracts/openapi/medicuria-maternity-v1.json) | 3.1.0 | 1.3.0 |
| [`medicuria-merge-check-v1.yaml`](../../contracts/openapi/medicuria-merge-check-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-ohn-exchange-v1.yaml`](../../contracts/openapi/medicuria-ohn-exchange-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-admin-records-v1.yaml`](../../contracts/openapi/medicuria-operations-admin-records-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-controller-routes-v1.json`](../../contracts/openapi/medicuria-operations-controller-routes-v1.json) | 3.1.0 | 0.1.0-route-parity |
| [`medicuria-operations-document-store-v1.yaml`](../../contracts/openapi/medicuria-operations-document-store-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-evidence-issuance-v1.json`](../../contracts/openapi/medicuria-operations-evidence-issuance-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-facility-settings-v1.json`](../../contracts/openapi/medicuria-operations-facility-settings-v1.json) | 3.1.0 | 1.2.0 |
| [`medicuria-operations-former-records-v1.json`](../../contracts/openapi/medicuria-operations-former-records-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m15-blood-donors-v1.yaml`](../../contracts/openapi/medicuria-operations-m15-blood-donors-v1.yaml) | 3.1.0 | 1.1.0 |
| [`medicuria-operations-m15-blood-requests-v1.yaml`](../../contracts/openapi/medicuria-operations-m15-blood-requests-v1.yaml) | 3.1.0 | 1.4.0 |
| [`medicuria-operations-m15-blood-units-v1.yaml`](../../contracts/openapi/medicuria-operations-m15-blood-units-v1.yaml) | 3.1.0 | 1.3.0 |
| [`medicuria-operations-m19-batch-cost-v1.yaml`](../../contracts/openapi/medicuria-operations-m19-batch-cost-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m19-billing-v1.json`](../../contracts/openapi/medicuria-operations-m19-billing-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m19-pharmacy-cover-v1.yaml`](../../contracts/openapi/medicuria-operations-m19-pharmacy-cover-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m21-procurement-forms-v1.json`](../../contracts/openapi/medicuria-operations-m21-procurement-forms-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m22-stock-requests-v1.json`](../../contracts/openapi/medicuria-operations-m22-stock-requests-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m22-stores-v1.json`](../../contracts/openapi/medicuria-operations-m22-stores-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m22-transfers-returns-v1.yaml`](../../contracts/openapi/medicuria-operations-m22-transfers-returns-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m25-fleet-v1.yaml`](../../contracts/openapi/medicuria-operations-m25-fleet-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m25-registers-v1.yaml`](../../contracts/openapi/medicuria-operations-m25-registers-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m25-transport-v1.json`](../../contracts/openapi/medicuria-operations-m25-transport-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m29-facility-profile-v1.json`](../../contracts/openapi/medicuria-operations-m29-facility-profile-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-operations-m31-documents-v1.json`](../../contracts/openapi/medicuria-operations-m31-documents-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m31-print-releases-v1.yaml`](../../contracts/openapi/medicuria-operations-m31-print-releases-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-m31-usual-templates-v1.json`](../../contracts/openapi/medicuria-operations-m31-usual-templates-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-native-signing-v1.json`](../../contracts/openapi/medicuria-operations-native-signing-v1.json) | 3.1.0 | 1.1.0 |
| [`medicuria-operations-patient-facts-v1.yaml`](../../contracts/openapi/medicuria-operations-patient-facts-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-operations-record-dtos-v1.json`](../../contracts/openapi/medicuria-operations-record-dtos-v1.json) | 3.1.0 | 0.2.0-record-parity |
| [`medicuria-operations-shared-v1.json`](../../contracts/openapi/medicuria-operations-shared-v1.json) | 3.1.0 | 1.0.0-draft |
| [`medicuria-portal-thread-files-v1.yaml`](../../contracts/openapi/medicuria-portal-thread-files-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-programmes-v1.yaml`](../../contracts/openapi/medicuria-programmes-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-referrals-registers-v1.yaml`](../../contracts/openapi/medicuria-referrals-registers-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-registration-draft.yaml`](../../contracts/openapi/medicuria-registration-draft.yaml) | 3.1.0 | 0.13.0-draft |
| [`medicuria-registration-release-gate.yaml`](../../contracts/openapi/medicuria-registration-release-gate.yaml) | 3.1.0 | 0.14.0-draft |
| [`medicuria-specialty-configuration-v1.json`](../../contracts/openapi/medicuria-specialty-configuration-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-specialty-planned-sessions-v1.json`](../../contracts/openapi/medicuria-specialty-planned-sessions-v1.json) | 3.1.0 | 1.0.0 |
| [`medicuria-staff-signin-audit-v1.yaml`](../../contracts/openapi/medicuria-staff-signin-audit-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-staff-signin-leaving-v1.yaml`](../../contracts/openapi/medicuria-staff-signin-leaving-v1.yaml) | 3.1.0 | 1.2.0 |
| [`medicuria-staff-signin-v1.yaml`](../../contracts/openapi/medicuria-staff-signin-v1.yaml) | 3.1.0 | 1.0.0 |
| [`medicuria-statistics-v1.yaml`](../../contracts/openapi/medicuria-statistics-v1.yaml) | 3.1.0 | 1.0.0 |
<!-- END GENERATED: contracts -->

## The API-first rule

The order of work for any change to this API is fixed:

1. The contract changes first. A change of behaviour starts as an edit of the contract file, with a new version and a changelog entry.
2. The handler changes next, then the screen.
3. The contract test pins the handler. `tests/test_triage_to_consultation_contract.py` must pass with the new handler and the new contract together.
4. The pages are rendered again with `python tools/render_api_reference.py`. `tests/test_api_reference_current.py` fails when they are not.

Something agreed but not yet built is marked in the contract with `x-status: planned-first-delivery`. The reference page prints such an element as planned. A planned element is never counted as working.

How the workflow goes for staff: [queue and triage](../workflows/02-queue-and-triage.md) and [consultation](../workflows/04-consultation.md). How the service is built: [architecture](../spec/01-architecture.md).

## Versions and compatibility

Rules in force today. Each one can be checked in the contract or its test:

1. All paths are under `/api/v1`.
2. The contract carries its own version. Every version has a changelog entry in the contract, newest first. The entry lists additions and changes of behaviour separately. The reference page prints the changelog at its end.
3. Changes so far have been additive: no member and no refusal code was removed. Changes of behaviour are named as such in the changelog. Read them before you upgrade.
4. Known inconsistencies of the service are documented as they are. They are not corrected silently. Example: a stale revision is answered 412 on a triage command and 409 on a queue ticket.
5. Request bodies are closed. A member the contract does not list is refused. A client cannot send a newer member to an older service.
6. The contract lists the members of every answer. A new answer member means a new contract version. Write your client so that an unknown answer member does not stop it.

Not decided yet, because no outside client exists:

- how long an old behaviour stays available after a change;
- how a deprecation is announced;
- what would lead to `/api/v2`.

These must be decided before any partner is given access.

## The common error shape

Every refusal, on every operation, has the same body.

<!-- BEGIN GENERATED: error-shape -->
The body of every refusal. `status` repeats the HTTP status; `code` is a fixed word a screen can act on. There is no free text and no patient detail.

| Member | Required | Type and limits | Meaning |
|---|---|---|---|
| `status` | yes | whole number, 400 to 599 |  |
| `code` | yes | text, pattern `^[a-z_]{2,64}$` |  |

No other member is sent.

Codes in use in this contract (28): `already_consulted`, `authentication_required`, `command_id_reused`, `conflict`, `constraint_violation`, `consultation_fee_not_configured`, `first_look_required`, `forbidden`, `in_consultation`, `invalid_request`, `lock_timeout`, `method_not_allowed`, `not_found`, `patient_deceased`, `patient_merged`, `payment_clearance_unavailable`, `payment_not_cleared`, `payment_policy_not_configured`, `permission_denied`, `point_inactive`, `serialization_conflict`, `service_unavailable`, `signing_authority_missing`, `stale_revision`, `started_by_colleague`, `state_conflict`, `unavailable`, `unsupported_media_type`. The [index of codes](triage-to-consultation.md#index-of-refusal-codes) lists where each one is answered.
<!-- END GENERATED: error-shape -->

Things to know:

- The HTTP status and the `code` together tell you what happened. There is no message text and no patient detail.
- A patient outside the caller's care, or in another facility, is answered `not_found`. This is deliberate: the service does not reveal that the patient exists.
- The handlers are not uniform. A missing permission is answered 404 `not_found` on triage and visit commands and 403 `permission_denied` on the consultation queue. A wrong content type is `invalid_request` on triage and visit commands and `unsupported_media_type` on the consultation queue. The reference page lists the exact codes of each operation. Rely on that list, not on a general rule.

## How retries work

A reply can be lost after the service has recorded the request. The contract says, for each operation, how to repeat it safely.

- `commandId`. The caller chooses a new UUID once for each intended step and sends it again unchanged when it retries that step. Triage commands and note commands require it. An action on a queue ticket accepts it and should always carry it.
- Replay. The same `commandId` with the identical request returns the first answer, with `replay` set to true. Nothing is recorded twice.
- Reuse. The same `commandId` with a different request is refused. On a queue ticket the answer is 409 `command_id_reused`. On triage and visit commands the answer is 404 `not_found`.
- `expectedRevision`. Each change names the revision the caller last read. If the record has changed since, nothing is recorded. The answer is 412 `stale_revision` on a triage command, 409 `stale_revision` on a queue ticket and 409 `state_conflict` on a visit command. Read the record again, then decide whether the step is still needed.
- After a lost reply, do not read the record again and change `expectedRevision` under the same `commandId`. That turns a safe retry into a reuse. Send the identical request.
- Repeating a signing request has side effects described in the reference page under [sign and send](triage-to-consultation.md#op-sendtriagecommand). Repeat it only to recover a lost reply.

<!-- BEGIN GENERATED: retry -->
| Operation | Retry rule | After a lost reply |
|---|---|---|
| [POST /triage/patients/{patientId}/cases/{caseId}/intake](triage-to-consultation.md#op-recordtriagearrival) | `replay-by-command-id` | Send the identical request again (same case identifier, command identifier and appointment); the first answer comes back with status 200 and replay true. |
| [POST /triage/patients/{patientId}/cases/{caseId}/commands](triage-to-consultation.md#op-sendtriagecommand) | `replay-by-command-id` | Send the identical request again (same command identifier, same expectedRevision, same content): the first receipt comes back with replay true and nothing is recorded or moved a second time, and for a signature handoff reports where the patient is at that moment; do not re-read the case and change expectedRevision, because the same command identifier with different content is answered 404. |
| [GET /triage/patients/{patientId}/cases/{caseId}/handoff](triage-to-consultation.md#op-readtriagehandoff) | `safe` | Send the request again; the read changes nothing. |
| [GET /triage/patients/{patientId}/cases/{caseId}/assessment](triage-to-consultation.md#op-readtriageassessment) | `safe` | Send the request again; the read changes nothing. |
| [GET /triage/facility-queue](triage-to-consultation.md#op-listtriagequeue) | `safe` | Send the request again. |
| [GET /triage/consultation-points](triage-to-consultation.md#op-listconsultationpoints) | `safe` | Send the request again. |
| [POST /triage/consultation-queue](triage-to-consultation.md#op-sendtoconsultationpoint) | `idempotent-by-natural-key` | Send the same request again: a patient has one live ticket in the facility, so a patient who was queued or moved is answered 200 with that ticket (created false, moved false), and a held patient is answered 202 again. |
| [GET /triage/consultation-queue](triage-to-consultation.md#op-listconsultationqueue) | `safe` | Send the request again. |
| [POST /triage/consultation-queue/returns](triage-to-consultation.md#op-returntoconsultation) | `idempotent-by-natural-key` | Send the request again: a patient who already waits is answered with the ticket they hold. |
| [POST /triage/consultation-queue/{entryId}](triage-to-consultation.md#op-actonconsultationticket) | `replay-by-command-id` | If the request carried a commandId, send the identical request again and the first answer comes back with replay true; if it did not, read the queue again and send the action again only when the ticket does not already show its result. |
| [GET /triage/consultation-queue/{entryId}/triage](triage-to-consultation.md#op-readtriageforticket) | `safe` | Send the request again; each read adds one audit entry and changes nothing else. |
| [GET /triage/consultation-patients/{entryId}](triage-to-consultation.md#op-readpatientforticket) | `safe` | Send the request again; each read adds audit entries and changes nothing else. |
| [GET /triage/reception-queue](triage-to-consultation.md#op-listreceptionqueue) | `safe` | Read the list again; reading changes nothing. |
| [POST /triage/reception-queue/{entryId}](triage-to-consultation.md#op-actonreceptionqueueticket) | `replay-by-command-id` | Send the identical request again with the same commandId; the first answer comes back with replay true. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/provision](triage-to-consultation.md#op-provisionencounter) | `re-read-then-retry` | Read the visit summary: if it answers 200 the visit exists and the first request succeeded; if it answers 404, send the request again with the same encounter identifier. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/commands](triage-to-consultation.md#op-sendencounternotecommand) | `replay-by-command-id` | Send the identical request again (same command identifier, same expectedRevision, same content); the first answer comes back with replay true. The same command identifier with different content is answered 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/summary](triage-to-consultation.md#op-readencountersummary) | `safe` | Send the request again. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/note-index](triage-to-consultation.md#op-listencounternotes) | `safe` | Send the request again. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}](triage-to-consultation.md#op-readencounternote) | `safe` | Send the request again. |
<!-- END GENERATED: retry -->

## States

A patient has at most one live consultation ticket in a facility. The lists and tables below come from the contract.

<!-- BEGIN GENERATED: states -->
**TriageStage**: `ARRIVED`, `WAITING`, `CALLED`, `ASSESSING`, `ASSESSED`, `PRIORITIZED`, `ASSIGNED`, `HANDED_OVER`, `CLOSED`. Where a triage case stands. ARRIVED: arrival recorded. WAITING: in a triage station's queue. CALLED: called by the nurse. ASSESSING: being assessed. ASSESSED: assessment signed. PRIORITIZED, ASSIGNED, HANDED_OVER and CLOSED belong to later steps outside this contract.

**QueueEntryState**: `WAITING`, `CALLED`, `IN_CONSULTATION`, `COMPLETED`, `REMOVED`. Where a consultation ticket stands. WAITING, CALLED and IN_CONSULTATION are live; COMPLETED and REMOVED are ended.

**Handoff**. Where the patient of one triage case stands for the doctor's queue: on the answer to a signature, and when it is read again later. QUEUED: the patient has a live consultation ticket; `pointId` is the point of that ticket, which is not always the point asked for (for example the patient is already with a doctor at another point). HELD: the patient will be queued at `pointId` when `waitingReason` clears. CONSULTED: a doctor has finished the consultation of this triage case, at `pointId`; nothing is left to send, and a request to send this case again is refused with `already_consulted`. NONE: the patient is in no queue, nothing is held for them and this triage case has not been seen by a doctor (for example no consultation point was named). The outcomes are looked for in this order: a live ticket, a finished consultation of this case, a held request, none.

**HeldReason**: `AWAITING_TRIAGE`, `AWAITING_VITALS`, `AWAITING_PAYMENT`. Why a patient is not yet in the doctor's queue. AWAITING_TRIAGE: no triage case yet (or it could not be read). AWAITING_VITALS: the triage assessment is not signed. AWAITING_PAYMENT: payment is not cleared.

**EncounterStage**: `PLANNED`, `ACTIVE`, `DISCHARGE_PLANNED`, `DISCHARGED`. PLANNED: created, not yet started. ACTIVE: the patient is being seen; notes can be written. DISCHARGE_PLANNED and DISCHARGED belong to later steps outside this contract.

Changes to: **triage case stage**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [recordTriageArrival](triage-to-consultation.md#op-recordtriagearrival) |  | no case with this identifier | ARRIVED | The new case starts at revision 1. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `FIRST_LOOK` | ARRIVED, WAITING, CALLED | unchanged | Records the first-look outcome. It may be repeated. Recording EMERGENCY, or replacing an earlier EMERGENCY, needs a reason in rationale. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `QUEUE_ENQUEUE` | ARRIVED | WAITING | Places the case in the queue of the triage station named in reference. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `PAYMENT_CHECK` | ARRIVED, WAITING | unchanged | Records the payment state read from billing at this moment. It never allows a call by itself. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `QUEUE_CALL` | WAITING | CALLED | The case must not be on a safety hold or paused. An emergency is called at once. A routine patient needs a recorded first look and a cleared payment. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `ASSESSMENT_BEGIN` | CALLED | ASSESSING | The case must not be on a safety hold or paused. The caller becomes the assessing nurse. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `ASSESSMENT_NARRATIVE` | ASSESSING | unchanged | Replaces the assessment text. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `OBSERVATION_RECORD` | ASSESSING | unchanged | Adds one measurement. Its time must be between the arrival and now, and its identifier must be new on this case. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `OBSERVATION_SET` | ASSESSING | unchanged | Adds every measurement of the set, each under the rules of OBSERVATION_RECORD, or none of them. |
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `ASSESSMENT_ATTEST` | ASSESSING | ASSESSED | At least one measurement or an assessment text must be recorded, and the case must not be on a safety hold. Once the signature is recorded, the service re-checks at once the requests that are held for this patient. |

Changes to: **consultation ticket**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendTriageCommand](triage-to-consultation.md#op-sendtriagecommand) | `ASSESSMENT_ATTEST` | no live ticket, a request held for the patient, WAITING or CALLED at another point | WAITING at the destination point (handoff QUEUED), or a held request (handoff HELD) | The destination is the point given in reference; without one, the point the patient is already held for; otherwise none. With reference, the request to send is recorded with the signature (both or neither), replaces any request held for the patient, and is re-checked until the patient is queued, the request is no longer needed or the hospital's hold period has passed; a patient with a live ticket at another point is moved as described for sending a patient. A patient who is with a doctor, or whose triage case was already seen, is not sent. |
| [sendToConsultationPoint](triage-to-consultation.md#op-sendtoconsultationpoint) |  | no live ticket | WAITING | The patient is eligible now (answer 201). |
| [sendToConsultationPoint](triage-to-consultation.md#op-sendtoconsultationpoint) |  | WAITING, CALLED, IN_CONSULTATION | unchanged | The patient already has a live ticket at this point (answer 200). A waiting or called ticket is refreshed and its revision rises by one; a ticket in consultation is not changed. |
| [sendToConsultationPoint](triage-to-consultation.md#op-sendtoconsultationpoint) |  | WAITING at another point, CALLED at another point | the ticket at the other point becomes REMOVED; a new ticket is WAITING at the requested point | The patient is eligible now and the request comes from staff, source TRIAGE or REGISTRATION (answer 200 with created false and moved true). The new ticket has a new identifier. It keeps the time the patient first queued when both tickets belong to the same triage case, and starts waiting now otherwise. |
| [sendToConsultationPoint](triage-to-consultation.md#op-sendtoconsultationpoint) |  | WAITING at another point, CALLED at another point | unchanged | The request is the patient's own check-in, source SCAN (answer 200 with created false and moved false). The ticket stays where staff sent the patient and pointId names that point. |
| [returnToConsultation](triage-to-consultation.md#op-returntoconsultation) | `return` | COMPLETED | a new ticket, WAITING | The latest finished consultation of the patient, ended within the hospital's follow-up period (orderLookback). |
| [returnToConsultation](triage-to-consultation.md#op-returntoconsultation) | `return` | IN_CONSULTATION | IN_CONSULTATION | Only a paused consultation: returnedAt is stamped. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `CALL` | WAITING, CALLED | CALLED | Records the call and tells the patient. Payment is not checked again. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `NO_ANSWER` | CALLED | WAITING | The ticket keeps its place and its last call time. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `START` | WAITING, CALLED | IN_CONSULTATION | The caller is recorded as the one who started (startedBy) and the opened visit, if any, is linked to the ticket. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `COMPLETE` | IN_CONSULTATION | COMPLETED | The ticket leaves the queue. The visit is not closed and no signed note is required. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `REMOVE` | WAITING, CALLED, IN_CONSULTATION | REMOVED | A reason is required. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `PAUSE` | IN_CONSULTATION | IN_CONSULTATION | A reason is required; pausedReason and pausedAt are set and the ticket stays in consultation. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `RESUME` | IN_CONSULTATION | IN_CONSULTATION | Clears pausedReason and pausedAt. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `SENT_IN` | CALLED | CALLED | Reception marks that the called patient has gone in; sentInAt is stamped once per call and a new CALL or NO_ANSWER clears it. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `TAKE_OVER` | IN_CONSULTATION | IN_CONSULTATION | Only a consultation a colleague started. A reason is required; startedBy becomes the caller and a pause is cleared. Both names are in the audit. The doctor who had started it gets one staff message (outbox event consultation.taken_over, no reason and no patient in it), and the caller becomes the responsible doctor of an outpatient visit that answered to the first doctor, when the caller may assign (encounter.assign). |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `SEND_TO` | IN_CONSULTATION | COMPLETED | pointId is required and names another active point, where a new WAITING ticket with the same triage case and visit is created. |
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `RETURN` | COMPLETED, IN_CONSULTATION | unchanged | From COMPLETED a new WAITING ticket is created at the same point; from a paused consultation returnedAt is stamped. |
| [actOnReceptionQueueTicket](triage-to-consultation.md#op-actonreceptionqueueticket) | `CALL` | WAITING | CALLED | Records the call and shows the number and door on the waiting room screen. |
| [actOnReceptionQueueTicket](triage-to-consultation.md#op-actonreceptionqueueticket) | `CALL_AGAIN` | CALLED | CALLED | Records another call of the same ticket. |
| [actOnReceptionQueueTicket](triage-to-consultation.md#op-actonreceptionqueueticket) | `NO_ANSWER` | CALLED | WAITING | The ticket keeps its place and its last call time. |
| [actOnReceptionQueueTicket](triage-to-consultation.md#op-actonreceptionqueueticket) | `SENT_IN` | CALLED | CALLED | Stamps who marked the patient gone in, once per call. |
| [actOnReceptionQueueTicket](triage-to-consultation.md#op-actonreceptionqueueticket) | `REMOVE` | WAITING, CALLED | REMOVED | The reason code is kept as the end reason. |

Changes to: **held request**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendToConsultationPoint](triage-to-consultation.md#op-sendtoconsultationpoint) |  | no live ticket, WAITING at another point, CALLED at another point | held: AWAITING_TRIAGE, AWAITING_VITALS or AWAITING_PAYMENT | The patient is not eligible yet (answer 202). A ticket at another point stays as it is. The request replaces the patient's earlier held requests. When the reason clears the patient is queued at the requested point, or moved there by a request from staff; the request is closed instead when it can no longer be queued (see the description) or when the hospital's hold period has passed. |
| [sendToConsultationPoint](triage-to-consultation.md#op-sendtoconsultationpoint) |  | held for the patient, at any point | closed: queued, or no longer needed | Done in the same change that stores the new held request or places the ticket, and written to the audit record. Never done when the request is refused. |

Changes to: **visit (encounter)**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [actOnConsultationTicket](triage-to-consultation.md#op-actonconsultationticket) | `START` | the visit already on the ticket, if still open, the patient's visit that is planned or in progress and was used within the reuse period, no such visit | ACTIVE and linked to the ticket | Done before the ticket changes, with the caller's own permissions; skipped when the caller may not open visits. A new visit gets an identifier derived from the ticket, so a repeated START continues the same visit. If the ticket change is then refused, the opened visit stays. |

Changes to: **visit (encounter) stage**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [provisionEncounter](triage-to-consultation.md#op-provisionencounter) |  | no visit with this identifier | PLANNED | The new visit starts at revision 0. |

Changes to: **note status**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendEncounterNoteCommand](triage-to-consultation.md#op-sendencounternotecommand) | `note.create_draft` | no note with this identifier | DRAFT | The visit must be ACTIVE. The caller becomes the note's author. |
| [sendEncounterNoteCommand](triage-to-consultation.md#op-sendencounternotecommand) | `note.title_draft` | DRAFT | unchanged | Author only. |
| [sendEncounterNoteCommand](triage-to-consultation.md#op-sendencounternotecommand) | `note.set_section` | DRAFT | unchanged | Author only. Sets or replaces one section. |
| [sendEncounterNoteCommand](triage-to-consultation.md#op-sendencounternotecommand) | `note.mark_confidential` | DRAFT | unchanged | Author only. |

Changes to: **visit (encounter) revision**

| Operation | Action | From | To | Condition |
|---|---|---|---|---|
| [sendEncounterNoteCommand](triage-to-consultation.md#op-sendencounternotecommand) |  | expectedRevision | expectedRevision + 1 | Every accepted step. |
<!-- END GENERATED: states -->

## Permissions

The service takes the caller, the hospital, the facility and the permissions from the bearer token and from the staff roster. It never takes them from the request. A request that carries an identity header is refused.

<!-- BEGIN GENERATED: permissions -->
| Operation | Permission checked by the service | Access to the patient |
|---|---|---|
| [POST /triage/patients/{patientId}/cases/{caseId}/intake](triage-to-consultation.md#op-recordtriagearrival) | `triage:intake`. | The caller needs current access to this patient for triage:intake, and the patient's registration must be active in this facility. |
| [POST /triage/patients/{patientId}/cases/{caseId}/commands](triage-to-consultation.md#op-sendtriagecommand) | By action: `FIRST_LOOK` needs `triage:assess`; `QUEUE_ENQUEUE` needs `triage:queue`; `PAYMENT_CHECK` needs `triage:queue`; `QUEUE_CALL` needs `triage:queue`; `ASSESSMENT_BEGIN` needs `triage:assess`; `ASSESSMENT_NARRATIVE` needs `triage:assess`; `OBSERVATION_RECORD` needs `triage:assess`; `OBSERVATION_SET` needs `triage:assess`; `ASSESSMENT_ATTEST` needs `triage:sign`. When ASSESSMENT_ATTEST names a consultation point in reference: `triage:queue` or `triage:handover`. | The caller needs current access to this patient for the permission of the action. Without it the answer is 404. |
| [GET /triage/patients/{patientId}/cases/{caseId}/handoff](triage-to-consultation.md#op-readtriagehandoff) | `triage:read`. | The caller needs current access to this patient for triage:read; otherwise the answer is 404. A case of another patient or of another facility is answered 404 as well. |
| [GET /triage/patients/{patientId}/cases/{caseId}/assessment](triage-to-consultation.md#op-readtriageassessment) | `triage:read`. | The caller needs current access to this patient for triage:read; otherwise the answer is 404. A case of another patient or of another facility is answered 404 as well. |
| [GET /triage/facility-queue](triage-to-consultation.md#op-listtriagequeue) | `triage:read`. | Each case is listed only when the caller has current access to that patient for triage:read. A caller without triage:read is answered 404. |
| [GET /triage/consultation-points](triage-to-consultation.md#op-listconsultationpoints) | `triage:read` or `consultation:manage`. |  |
| [POST /triage/consultation-queue](triage-to-consultation.md#op-sendtoconsultationpoint) | When source is TRIAGE: `triage:queue` or `triage:handover`. When source is REGISTRATION: `triage:queue`. When source is SCAN: `triage:queue` or `consultation:checkin`. | Staff need current access to this patient for triage:read. A check-in identity (consultation:checkin with source SCAN) is limited to the patients in its own verified scope. Otherwise the answer is 404. The patient's registration must be active. |
| [GET /triage/consultation-queue](triage-to-consultation.md#op-listconsultationqueue) | `triage:read`. When pointId names a point the caller is not assigned to: `triage:queue` or `consultation:manage`. | A ticket is shown only when its patient is in the caller's care and the caller has current access to that patient for triage:read. |
| [POST /triage/consultation-queue/returns](triage-to-consultation.md#op-returntoconsultation) | `triage:queue` or `triage:receive`. The nurse who runs the queue or a receiving clinician. | The caller needs current access to the patient for triage:read; otherwise the answer is 404. |
| [POST /triage/consultation-queue/{entryId}](triage-to-consultation.md#op-actonconsultationticket) | When action is START, COMPLETE, PAUSE, RESUME or SEND_TO: `triage:receive`; assignment to the consultation point: always, except for the clinician who started the consultation. When action is TAKE_OVER: `triage:receive`; assignment to the consultation point: never. When action is CALL, NO_ANSWER, REMOVE, SENT_IN or RETURN: `triage:queue` or `triage:receive`; assignment to the consultation point: only when the caller does not hold triage:queue. A missing permission or a missing assignment to the ticket's consultation point is answered 403 permission_denied. Opening the visit on START uses the caller's encounter.read, encounter.provision and encounter.write when the caller holds them; they are not required. | The caller needs current access to the ticket's patient for triage:read; otherwise the answer is 404. |
| [GET /triage/consultation-queue/{entryId}/triage](triage-to-consultation.md#op-readtriageforticket) | `triage:read`. When the caller is not assigned to the ticket's point: `triage:queue`. | The patient must be in the caller's care and the caller needs current access to that patient for triage:read; otherwise the answer is 404. |
| [GET /triage/consultation-patients/{entryId}](triage-to-consultation.md#op-readpatientforticket) | `triage:read`. When the caller is not assigned to the ticket's point: `triage:queue`. | The patient must be in the caller's care and the caller needs current access to that patient for triage:read; otherwise the answer is 404. |
| [GET /triage/reception-queue](triage-to-consultation.md#op-listreceptionqueue) | `consultation:arrival` or `consultation:manage`. A caller without either permission is answered 403 permission_denied. | None: no clinical data is read or returned. The registered patient is named only when the caller's care scope covers them. |
| [POST /triage/reception-queue/{entryId}](triage-to-consultation.md#op-actonreceptionqueueticket) | `consultation:arrival` or `consultation:manage`. A caller without either permission is answered 403 permission_denied. | None: no clinical data is read or returned. The registered patient is named only when the caller's care scope covers them. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/provision](triage-to-consultation.md#op-provisionencounter) | `encounter.provision`. | The caller needs current access to this patient for encounter.provision, and the patient's registration must be active in this facility; otherwise the answer is 404. |
| [POST /clinical/patients/{patientId}/encounters/{encounterId}/commands](triage-to-consultation.md#op-sendencounternotecommand) | `note.write`. | The caller needs current access to this patient for note.write; otherwise the answer is 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/summary](triage-to-consultation.md#op-readencountersummary) | `encounter.read`. | The caller needs current access to this patient for encounter.read; otherwise the answer is 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/note-index](triage-to-consultation.md#op-listencounternotes) | `note.read`. When to see confidential notes in the list: `note.read.confidential`. | The caller needs current access to this patient for note.read; otherwise the answer is 404. |
| [GET /clinical/patients/{patientId}/encounters/{encounterId}/notes/{noteId}](triage-to-consultation.md#op-readencounternote) | `note.read`. When the note is confidential: `note.read.confidential`. | The caller needs current access to this patient for note.read; otherwise the answer is 404. |
<!-- END GENERATED: permissions -->

## What is not offered yet

- No partner onboarding. There is no way to register an outside system as a client.
- No API keys and no sign-in for an outside API client. This is true on the test stack as well. See [SANDBOX.md](SANDBOX.md).
- No SDK and no generated client library.
- No production access for an outside client.
- No sandbox on the internet. The sandbox is the test stack, started on a developer machine.
- No recorder for an outside client's own exchanges. The only recorder is inside the browser journey of the test stack.
- No interactive reference. The reference is a Markdown page.
- No French version of these pages.

## Keeping these pages current

| When | Run |
|---|---|
| After any change of a file in `contracts/openapi` | `python tools/render_api_reference.py` |
| To check the pages without writing | `python tools/render_api_reference.py --check` |
| To check pages, examples and links | `python tests/test_api_reference_current.py` |
| To check the contract against the handler sources | `python tests/test_triage_to_consultation_contract.py` |
| To check the journey's recording table without a stack | `node tests/m03_triage_to_consultation.browser.cjs --self-check` |

Adding, removing or re-versioning any contract file changes the list on this page, so it needs a new render too.
