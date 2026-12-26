# API

## 1. API first (owner, 12 December)

- Write or update the versioned OpenAPI 3.1 contract **before** the handler or the screen: request fields, permissions, errors, state transitions and retry behaviour.
- The contract is the source. Contracts generated from code become checks that the code matches; they are not the design.
- A generated specification, a mock or a hardcoded status is not a working feature.
- Every workflow, once built, is checked against a running service (as the triage-to-consultation journey already is), not only by static comparison.
- Generated human-readable reference pages live in `docs/api/` (rendered by `tools/render_api_reference.py`, checked in CI). They are not edited by hand.

## 2. Conventions

From architecture v2.1 §9 and the backend plan. New contracts follow all of them; existing contracts move towards them by **adding** fields and headers, never by breaking a client.

- **Versions:** versioned paths (`/api/v1/...`). Additive changes preferred; a breaking change needs a new version, a migration note and a deprecation period.
- **Errors:** RFC 9457 `application/problem+json` with `type`, `title`, `status`, `code` and `correlationId` (decision D4 recommended). Existing `code` and `error` fields stay during the rollout. No stack traces, no unnecessary patient data.
- **Status codes:** 401 not signed in; 403 not permitted (the web proxy currently answers 404 or 401 in places, which is a known deviation); 409 business conflict; 412 stale version; 422 invalid content; 429 throttled with retry guidance; 503 temporarily unavailable with retry guidance.
- **Retries:** `Idempotency-Key` header on every retryable effect, scoped by tenant, caller and operation. The same key with a different body is a conflict. clinical-core's `commandId` in the body stays and maps to the key.
- **Versions on records:** `ETag` / `If-Match` where a record carries a version; writes return the committed version.
- **Lists:** cursor pagination for new lists; bounded queries, uploads and exports; allow-listed sort and filter fields.
- **Asynchronous work:** 202 plus a status resource; accepted is not completed.
- **Security:** OIDC bearer tokens checked on the server; one security-scheme name across contracts; machine identities scoped and rotated.
- **Hospital time:** times are exchanged with offsets; display uses the hospital time zone setting (default Africa/Douala).
- **Patient sex:** contracts offer `male` and `female` only; an absent value is allowed only where emergency or mass-casualty registration permits it.
- **Webhooks to partners:** signed, with event IDs, replay protection and bounded retries.

## 3. API as a product (later phases)

In order, once contracts are complete: an API catalogue rendered from the contracts; the version and deprecation policy; a synthetic-data sandbox (exists for the triage workflow, `docs/api/SANDBOX.md`); partner credentials and quotas through the interoperability module; generated clients for the web and phone apps; a FHIR R4 facade with a CapabilityStatement (Patient, Encounter, Observation, MedicationRequest, DiagnosticReport first).

## 4. Checks in CI (backend plan, phase A and C)

Existing: static tests compare contracts with source code; one workflow is checked against a running service. To add (tools need decision D3): an OpenAPI linter with house rules; a breaking-change diff against `main`; contract checks on every pull request instead of path filters; a failure when code and contract differ.

## 5. Current deviations (24 December 2026)

- The 131 contract files list 2,472 operations. 1,521 of them describe a successful answer. The other 951 are lists of addresses: most of laboratory, imaging, pharmacy, insurance, stores and billing.
- **No contract file:** devices. **Partly covered:** specialty packages (planned sessions only), patient portal, blood bank, identity and access, and some clinical-core addresses.
- Errors come in more than one shape. New work uses `application/problem+json`.
- Retries use either `Idempotency-Key` or `commandId`. Pagination is mixed.
- There is no linter, no check for breaking changes, no catalogue, no partner credentials and no FHIR server.

## 6. Contract list

All files in `contracts/openapi/` declare OpenAPI 3.1.0. Counted by a script on 24 December 2026: one operation is one address with one method; it counts as described when a success response has content or is a 204. `medicuria-programmes-v1.overrides.yaml` is left out: it is an input for the programmes contract, not a contract.

<!-- BEGIN GENERATED: contract-table -->
| Contract | Modules | Operations | With a described answer |
|---|---|---|---|
| `medicuria-appointments-quarantine.yaml` | Appointments and scheduling | 1 | 1 |
| `medicuria-clinical-death-confirmations-v1.json` | Encounters, admission and beds | 4 | 3 |
| `medicuria-clinical-hand-offs-v1.json` | shared | 3 | 3 |
| `medicuria-clinical-order-search-v1.json` | Clinical notes and diagnoses | 1 | 1 |
| `medicuria-clinical-portal-consent-events-v1.yaml` | Patient portal | 1 | 1 |
| `medicuria-clinical-restricted-records-v1.json` | Consent and privacy | 6 | 6 |
| `medicuria-clinical-staff-session-v1.json` | shared | 2 | 2 |
| `medicuria-clinical-workflow-rules-v1.json` | Triage and emergency intake, Facility configuration | 2 | 2 |
| `medicuria-consultation-point-places-v1.json` | Triage and emergency intake | 5 | 5 |
| `medicuria-director-governance-v1.yaml` | Operations and analytics | 34 | 32 |
| `medicuria-foundation.yaml` | shared | 2 | 2 |
| `medicuria-incidents-v1.json` | Nursing care | 10 | 0 |
| `medicuria-insurance-registers-v1.yaml` | Insurance and claims | 7 | 7 |
| `medicuria-loopback-read-boundary.yaml` | shared | 4 | 0 |
| `medicuria-m01-identity-extensions-fail-closed-v1.json` | Patient registration | 3 | 0 |
| `medicuria-m01-patient-attributes-v1.json` | Patient registration | 10 | 1 |
| `medicuria-m01-patient-registry-v1.json` | Patient registration | 30 | 22 |
| `medicuria-m02-follow-ups-v1.yaml` | Appointments and scheduling | 3 | 3 |
| `medicuria-m02-scheduling-v1.yaml` | Appointments and scheduling | 43 | 6 |
| `medicuria-m03-acuity-policy-v1.yaml` | Triage and emergency intake | 4 | 1 |
| `medicuria-m03-arrival-identify-v1.yaml` | Triage and emergency intake | 7 | 6 |
| `medicuria-m03-doctor-home-v1.json` | Triage and emergency intake | 4 | 4 |
| `medicuria-m03-emergency-case-events-v1.yaml` | Triage and emergency intake | 6 | 6 |
| `medicuria-m03-emergency-intake-v1.yaml` | Triage and emergency intake | 1 | 1 |
| `medicuria-m03-emergency-pre-alerts-v1.yaml` | Triage and emergency intake | 3 | 3 |
| `medicuria-m03-emergency-resuscitation-v1.yaml` | Triage and emergency intake | 5 | 5 |
| `medicuria-m03-emergency-shift-handover-v1.yaml` | Triage and emergency intake | 4 | 4 |
| `medicuria-m03-queue-annotations-v1.yaml` | Triage and emergency intake | 2 | 2 |
| `medicuria-m03-triage-restricted-v1.yaml` | Triage and emergency intake | 5 | 5 |
| `medicuria-m04-adt-workflow-v1.json` | Encounters, admission and beds | 37 | 21 |
| `medicuria-m04-bed-occupancy-v1.json` | Encounters, admission and beds | 17 | 8 |
| `medicuria-m04-encounter-worklist-v1.json` | Encounters, admission and beds | 1 | 1 |
| `medicuria-m04-transfer-details-v1.json` | Encounters, admission and beds | 2 | 2 |
| `medicuria-m040506-restricted-v1.json` | Encounters, admission and beds, Clinical notes and diagnoses, Observations and vitals | 7 | 3 |
| `medicuria-m05-attachments-authority-v1.json` | Clinical notes and diagnoses | 7 | 0 |
| `medicuria-m05-consultation-summary-v1.json` | Clinical notes and diagnoses | 3 | 3 |
| `medicuria-m05-diagnoses-v1.json` | Clinical notes and diagnoses | 5 | 0 |
| `medicuria-m05-doctor-desk-v1.json` | Clinical notes and diagnoses | 7 | 7 |
| `medicuria-m05-note-signature-worklist-v1.json` | Clinical notes and diagnoses | 1 | 1 |
| `medicuria-m05-patient-calls-v1.json` | Clinical notes and diagnoses | 2 | 2 |
| `medicuria-m05-practitioner-registry-v1.json` | Clinical notes and diagnoses | 9 | 2 |
| `medicuria-m06-observation-governance-v1.json` | Observations and vitals | 21 | 17 |
| `medicuria-m07-allergies-v1.json` | Allergies | 15 | 2 |
| `medicuria-m08-medication-v1.json` | Medication prescribing | 39 | 39 |
| `medicuria-m08-pharmacy-prescription-v1.yaml` | Medication prescribing | 1 | 1 |
| `medicuria-m09-medication-administration-v1.json` | Medication administration | 21 | 13 |
| `medicuria-m10-nursing-v1.json` | Nursing care | 101 | 29 |
| `medicuria-m11-laboratory-v1.json` | Laboratory | 94 | 0 |
| `medicuria-m12-imaging-v1.json` | Imaging and radiology | 47 | 0 |
| `medicuria-m13-pharmacy-admin-requests-v1.yaml` | Pharmacy dispensing | 3 | 3 |
| `medicuria-m13-pharmacy-medicine-reference-v1.yaml` | Pharmacy dispensing | 9 | 2 |
| `medicuria-m13-pharmacy-order-deliveries-v1.yaml` | Pharmacy dispensing | 2 | 2 |
| `medicuria-m13-pharmacy-supplier-follow-up-v1.yaml` | Pharmacy dispensing | 5 | 1 |
| `medicuria-m13-pharmacy-v1.json` | Pharmacy dispensing | 82 | 4 |
| `medicuria-m14-case-records-v1.json` | Surgery and theatre | 8 | 8 |
| `medicuria-m14-cases-list-v1.json` | Surgery and theatre | 3 | 3 |
| `medicuria-m14-cssd-v1.json` | Surgery and theatre | 18 | 18 |
| `medicuria-m14-drawn-rules-v1.json` | Surgery and theatre | 8 | 8 |
| `medicuria-m14-periop-v1.json` | Surgery and theatre | 8 | 8 |
| `medicuria-m14-recovery-handover-v1.json` | Surgery and theatre | 4 | 4 |
| `medicuria-m14-ward-links-v1.json` | Surgery and theatre | 8 | 8 |
| `medicuria-m16-referrals-v1.yaml` | Referrals and transitions | 16 | 3 |
| `medicuria-m18-portal-admin-v1.yaml` | Patient portal | 6 | 6 |
| `medicuria-m18-portal-care-family-v1.yaml` | Patient portal | 21 | 21 |
| `medicuria-m18-portal-death-marks-v1.yaml` | Patient portal | 1 | 1 |
| `medicuria-m18-portal-releases-v1.yaml` | Patient portal | 4 | 2 |
| `medicuria-m20-insurance-v1.json` | Insurance and claims | 40 | 0 |
| `medicuria-m21-procurement-code-governance-routes-v1.json` | Procurement and suppliers | 3 | 0 |
| `medicuria-m21-procurement-ext-routes-v1.json` | Procurement and suppliers | 9 | 0 |
| `medicuria-m21-procurement-governance-routes-v1.json` | Procurement and suppliers | 10 | 0 |
| `medicuria-m21-procurement-routes-v1.json` | Procurement and suppliers | 36 | 2 |
| `medicuria-m23-maintenance-v1.yaml` | Assets and maintenance | 25 | 25 |
| `medicuria-m24-hr-v1.yaml` | Human resources and payroll | 235 | 233 |
| `medicuria-m24-leaving-v1.yaml` | Human resources and payroll | 11 | 11 |
| `medicuria-m24-self-requests-v1.json` | Human resources and payroll | 4 | 3 |
| `medicuria-m26-nutrition-v1.yaml` | Catering and diets | 47 | 47 |
| `medicuria-m27-mortuary-registers-v1.yaml` | Mortuary | 5 | 5 |
| `medicuria-m27-mortuary-v1.yaml` | Mortuary | 15 | 15 |
| `medicuria-m28-analytics-v1.yaml` | Operations and analytics | 77 | 77 |
| `medicuria-m29-casualty-history-v1.yaml` | Facility configuration | 1 | 1 |
| `medicuria-m29-emergency-status-v1.yaml` | Facility configuration | 3 | 3 |
| `medicuria-m29-public-hospital-identity-v1.yaml` | Facility configuration | 1 | 1 |
| `medicuria-m30-content-v1.yaml` | Terminology and clinical content | 59 | 59 |
| `medicuria-m31-portal-documents-v1.yaml` | Forms and documents, Patient portal | 2 | 2 |
| `medicuria-m32-privacy-v1.yaml` | Consent and privacy | 44 | 18 |
| `medicuria-m34-audit-v1.yaml` | Audit and provenance | 24 | 11 |
| `medicuria-m35-integrations-v1.yaml` | Interoperability | 22 | 8 |
| `medicuria-m37-notification-delivery-v1.json` | Notifications | 46 | 46 |
| `medicuria-m37-portal-consent-feed-v1.yaml` | Notifications, Patient portal | 1 | 1 |
| `medicuria-m38-offline-v1.yaml` | Offline synchronization | 36 | 36 |
| `medicuria-m39-fleet-v1.yaml` | Tenant and cell fleet | 40 | 40 |
| `medicuria-m40-reliability-v1.yaml` | Reliability and recovery | 54 | 54 |
| `medicuria-m40-support-requests-v1.json` | Reliability and recovery | 2 | 2 |
| `medicuria-maternity-v1.json` | Nursing care | 46 | 46 |
| `medicuria-merge-check-v1.yaml` | Patient registration | 4 | 4 |
| `medicuria-ohn-exchange-v1.yaml` | Interoperability, Health programmes | 5 | 4 |
| `medicuria-operations-admin-records-v1.yaml` | Forms and documents | 6 | 6 |
| `medicuria-operations-controller-routes-v1.json` | shared | 21 | 0 |
| `medicuria-operations-document-store-v1.yaml` | Forms and documents | 3 | 3 |
| `medicuria-operations-evidence-issuance-v1.json` | Referrals and transitions, Mortuary, Consent and privacy | 3 | 3 |
| `medicuria-operations-facility-settings-v1.json` | Facility configuration | 3 | 0 |
| `medicuria-operations-former-records-v1.json` | Forms and documents | 2 | 2 |
| `medicuria-operations-m15-blood-donors-v1.yaml` | Blood bank | 4 | 4 |
| `medicuria-operations-m15-blood-requests-v1.yaml` | Blood bank | 6 | 6 |
| `medicuria-operations-m15-blood-units-v1.yaml` | Blood bank | 3 | 3 |
| `medicuria-operations-m19-batch-cost-v1.yaml` | Billing and cashier | 1 | 1 |
| `medicuria-operations-m19-billing-v1.json` | Billing and cashier | 180 | 19 |
| `medicuria-operations-m19-pharmacy-cover-v1.yaml` | Billing and cashier | 1 | 1 |
| `medicuria-operations-m21-procurement-forms-v1.json` | Procurement and suppliers | 17 | 17 |
| `medicuria-operations-m22-stock-requests-v1.json` | Stores | 29 | 29 |
| `medicuria-operations-m22-stores-v1.json` | Stores | 114 | 3 |
| `medicuria-operations-m22-transfers-returns-v1.yaml` | Stores | 4 | 2 |
| `medicuria-operations-m25-fleet-v1.yaml` | Transport and ambulances | 8 | 8 |
| `medicuria-operations-m25-registers-v1.yaml` | Transport and ambulances | 6 | 6 |
| `medicuria-operations-m25-transport-v1.json` | Transport and ambulances | 13 | 0 |
| `medicuria-operations-m29-facility-profile-v1.json` | Facility configuration | 7 | 7 |
| `medicuria-operations-m31-documents-v1.json` | Forms and documents | 11 | 11 |
| `medicuria-operations-m31-print-releases-v1.yaml` | Forms and documents | 3 | 3 |
| `medicuria-operations-native-signing-v1.json` | Forms and documents | 17 | 0 |
| `medicuria-operations-record-dtos-v1.json` | shared | 0 | 0 |
| `medicuria-operations-shared-v1.json` | shared | 21 | 21 |
| `medicuria-portal-thread-files-v1.yaml` | Patient portal | 3 | 1 |
| `medicuria-programmes-v1.yaml` | Health programmes | 133 | 133 |
| `medicuria-referrals-registers-v1.yaml` | Referrals and transitions | 10 | 10 |
| `medicuria-registration-draft.yaml` | Patient registration | 0 | 0 |
| `medicuria-registration-release-gate.yaml` | Patient registration | 0 | 0 |
| `medicuria-specialty-configuration-v1.json` | Specialty clinical packages | 2 | 2 |
| `medicuria-specialty-planned-sessions-v1.json` | Specialty clinical packages | 4 | 4 |
| `medicuria-staff-signin-leaving-v1.yaml` | Identity and access | 2 | 2 |
| `medicuria-staff-signin-v1.yaml` | Identity and access | 42 | 42 |
| `medicuria-statistics-v1.yaml` | Operations and analytics | 15 | 15 |
| `medicuria-triage-to-consultation-v1.json` | Triage and emergency intake, Clinical notes and diagnoses | 19 | 19 |
<!-- END GENERATED: contract-table -->

## Open decisions for the owner

- D3 (new build tools) and D4 (problem+json added without breaking clients) of the backend plan.
