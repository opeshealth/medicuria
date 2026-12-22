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

Existing: about 50 static tests compare contracts with source code; one workflow is checked against a running service. To add (tools need decision D3): an OpenAPI linter with house rules; a breaking-change diff against `main`; contract checks on every pull request instead of path filters; a failure when code and contract differ.

## 5. Current deviations (13 December 2026)

- Routes with **no contract**: patient portal (52 routes), specialty packages (21), devices (30), blood bank (17), most of surgery and theatre, referral evidence (9), about 25 clinical-core routes (queue calls, arrivals, nurse assignments, staff cell), identity and access.
- About 44% of operations describe no success response; billing, laboratory, imaging, nursing, insurance, stores, transport and procurement contracts are route lists.
- Errors come in four shapes in contracts and two at runtime; none is problem+json; no correlation IDs.
- Retries use either `Idempotency-Key` or `commandId`; pagination is mixed; security schemes have 11 names.
- No linter, no breaking-change check, no version or deprecation policy, no catalogue, no partner credentials, no FHIR server.

Closing these is backend plan phase C; each module file lists its own contract gaps.

## 6. Contract list

All files in `contracts/openapi/` declare OpenAPI 3.1.0. Counts below are a rough reading on 13 December 2026: an operation counts as described when a success response has content or is a 204.

<!-- BEGIN GENERATED: contract-table -->
| Contract | Modules | Operations | With a described success response |
|---|---|---|---|
| `medicuria-appointments-quarantine.yaml` | Appointments and scheduling | 1 | 1 |
| `medicuria-clinical-workflow-rules-v1.json` | Triage and emergency intake | 2 | 2 |
| `medicuria-foundation.yaml` | shared | 2 | 2 |
| `medicuria-loopback-read-boundary.yaml` | shared | 4 | 0 |
| `medicuria-m01-identity-extensions-fail-closed-v1.json` | Patient registration | 3 | 0 |
| `medicuria-m01-patient-attributes-v1.json` | Patient registration | 9 | 0 |
| `medicuria-m01-patient-registry-v1.json` | Patient registration | 21 | 13 |
| `medicuria-m02-scheduling-v1.yaml` | Appointments and scheduling | 33 | 3 |
| `medicuria-m03-acuity-policy-v1.yaml` | Triage and emergency intake | 4 | 1 |
| `medicuria-m03-emergency-intake-v1.yaml` | Triage and emergency intake | 1 | 1 |
| `medicuria-m03-queue-annotations-v1.yaml` | Triage and emergency intake | 2 | 2 |
| `medicuria-m03-triage-restricted-v1.yaml` | Triage and emergency intake | 5 | 5 |
| `medicuria-m04-adt-workflow-v1.json` | Encounters, admission and beds | 13 | 0 |
| `medicuria-m04-bed-occupancy-v1.json` | Encounters, admission and beds | 17 | 7 |
| `medicuria-m040506-restricted-v1.json` | Encounters, admission and beds, Clinical notes and diagnoses, Observations and vitals | 7 | 3 |
| `medicuria-m05-attachments-authority-v1.json` | Clinical notes and diagnoses | 7 | 0 |
| `medicuria-m05-diagnoses-v1.json` | Clinical notes and diagnoses | 4 | 0 |
| `medicuria-m05-note-signature-worklist-v1.json` | Clinical notes and diagnoses | 1 | 1 |
| `medicuria-m05-practitioner-registry-v1.json` | Clinical notes and diagnoses | 7 | 0 |
| `medicuria-m06-observation-governance-v1.json` | Observations and vitals | 14 | 10 |
| `medicuria-m07-allergies-v1.json` | Allergies | 13 | 1 |
| `medicuria-m08-medication-v1.json` | Medication prescribing | 27 | 27 |
| `medicuria-m09-medication-administration-v1.json` | Medication administration | 16 | 5 |
| `medicuria-m10-nursing-v1.json` | Nursing care | 35 | 0 |
| `medicuria-m11-laboratory-v1.json` | Laboratory | 48 | 0 |
| `medicuria-m12-imaging-v1.json` | Imaging and radiology | 22 | 0 |
| `medicuria-m13-pharmacy-v1.json` | Pharmacy dispensing | 38 | 1 |
| `medicuria-m14-case-records-v1.json` | Surgery and theatre | 6 | 6 |
| `medicuria-m14-cssd-v1.json` | Surgery and theatre | 18 | 18 |
| `medicuria-m14-recovery-handover-v1.json` | Surgery and theatre | 4 | 4 |
| `medicuria-m16-referrals-v1.yaml` | Referrals and transitions | 12 | 1 |
| `medicuria-m20-insurance-v1.json` | Insurance and claims | 31 | 0 |
| `medicuria-m21-procurement-code-governance-routes-v1.json` | Procurement and suppliers | 3 | 0 |
| `medicuria-m21-procurement-ext-routes-v1.json` | Procurement and suppliers | 9 | 0 |
| `medicuria-m21-procurement-governance-routes-v1.json` | Procurement and suppliers | 10 | 0 |
| `medicuria-m21-procurement-routes-v1.json` | Procurement and suppliers | 6 | 0 |
| `medicuria-m23-maintenance-v1.yaml` | Assets and maintenance | 25 | 25 |
| `medicuria-m24-hr-v1.yaml` | Human resources and payroll | 93 | 93 |
| `medicuria-m26-nutrition-v1.yaml` | Catering and diets | 40 | 40 |
| `medicuria-m27-mortuary-v1.yaml` | Mortuary | 15 | 15 |
| `medicuria-m28-analytics-v1.yaml` | Operations and analytics | 71 | 71 |
| `medicuria-m30-content-v1.yaml` | Terminology and clinical content | 56 | 56 |
| `medicuria-m32-privacy-v1.yaml` | Consent and privacy | 32 | 7 |
| `medicuria-m34-audit-v1.yaml` | Audit and provenance | 16 | 3 |
| `medicuria-m35-integrations-v1.yaml` | Interoperability | 22 | 8 |
| `medicuria-m37-notification-delivery-v1.json` | Notifications | 24 | 24 |
| `medicuria-m38-offline-v1.yaml` | Offline synchronization | 36 | 36 |
| `medicuria-m39-fleet-v1.yaml` | Tenant and cell fleet | 40 | 40 |
| `medicuria-m40-reliability-v1.yaml` | Reliability and recovery | 50 | 50 |
| `medicuria-ohn-exchange-v1.yaml` | Interoperability, Health programmes | 5 | 4 |
| `medicuria-operations-controller-routes-v1.json` | shared | 21 | 0 |
| `medicuria-operations-evidence-issuance-v1.json` | Referrals and transitions, Mortuary, Consent and privacy | 3 | 3 |
| `medicuria-operations-facility-settings-v1.json` | Facility configuration | 2 | 0 |
| `medicuria-operations-m19-billing-v1.json` | Billing and cashier | 102 | 0 |
| `medicuria-operations-m22-stores-v1.json` | Stores | 16 | 0 |
| `medicuria-operations-m25-transport-v1.json` | Transport and ambulances | 12 | 0 |
| `medicuria-operations-m29-facility-profile-v1.json` | Facility configuration | 4 | 4 |
| `medicuria-operations-m31-documents-v1.json` | Forms and documents | 10 | 10 |
| `medicuria-operations-native-signing-v1.json` | Forms and documents | 17 | 0 |
| `medicuria-operations-record-dtos-v1.json` | shared | 0 | 0 |
| `medicuria-operations-shared-v1.json` | shared | 21 | 21 |
| `medicuria-programmes-v1.yaml` | Health programmes | 106 | 106 |
| `medicuria-registration-draft.yaml` | Patient registration | 0 | 0 |
| `medicuria-registration-release-gate.yaml` | Patient registration | 0 | 0 |
| `medicuria-statistics-v1.yaml` | Operations and analytics | 15 | 15 |
| `medicuria-triage-to-consultation-v1.json` | Triage and emergency intake, Clinical notes and diagnoses | 16 | 16 |
<!-- END GENERATED: contract-table -->

## Open decisions for the owner

- D3 (new build tools) and D4 (problem+json added without breaking clients) of the backend plan.
