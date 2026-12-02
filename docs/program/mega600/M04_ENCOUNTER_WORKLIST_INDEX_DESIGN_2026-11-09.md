# M04-S01 encounter worklist index: design decision (2026-11-09)

Engineering design only. No acceptance claim; `M04-S01-FIELDS` stays `unverified`.

## Problem

M04-S01 needs "Patient, type, department, clinician, status and start time" across a facility. Encounter state lives in the AES-GCM case aggregate (`medicuria_longitudinal_cases_quarantine`), which cannot be queried, and whose RLS scope is a single patient and encounter.

## Decision

Add `encounter_worklist_index` (V043, R043), holding only:

| Column | Why it may be stored in clear |
| --- | --- |
| `tenant_id`, `facility_id`, `patient_id`, `encounter_id` | opaque identifiers, already in clear on the case row and events |
| `stage` | closed enum (`PLANNED`, `ACTIVE`, `DISCHARGE_PLANNED`, `DISCHARGED`), enforced by CHECK; an operational lifecycle state, like bed occupancy (V024) |
| `revision` | a counter, used to keep writes monotonic |
| `started_at`, `updated_at` | operational times |

Not stored, deliberately: encounter type, department, clinician, admission reason, discharge plan, location, room, notes, observations, diagnoses, patient name. Type and department can reveal the nature of care; several are free text. No column accepts free text.

## Consequence for the screen

The index supplies status and start time. Patient name comes from the M01 registry under the caller's authorization. **Type, department and clinician are not served by this index.** Showing them needs either a per-row read of the encrypted summary, which already runs under the per-patient consent path, or a governed decision that specific closed codes may be indexed. That decision is the owner's; `M04-S01-FIELDS` is only partly met until it is taken.

## Alternatives rejected

| Option | Reason |
| --- | --- |
| Decrypt every case on each list | Key use and load scale with facility size; a bulk decrypt path across patients is exactly what the per-case scope exists to prevent |
| Denormalize type, department, clinician | Plaintext clinical context, which the requirement forbids |
| Deterministic encryption or blind indexes for those fields | Equality leakage over small value sets; adds key-management surface for no filtering need yet |
| Asynchronous projection from the outbox | The list could disagree with committed state, and a lost event would hide a patient from a worklist. The same-transaction write has neither problem |

## Access

Write: same transaction as the case row (`saveAtomically`, provisioning), under the full four-part scope (R043); monotonic in `revision`; a write failure fails the command. No DELETE grant. Foreign keys bind each row to its case row and to `patient_master_index`, so a case for a patient unknown to the registry cannot be indexed and its command fails.

Read: `GET /api/v1/clinical/encounters/worklist[?stage=&after=&limit=]` needs capability `encounter.worklist`. RLS limits to tenant and facility; the service then restricts to the caller's care scope, so with `PatientCareScopePort` unconfigured the list is empty. No M32 evidence is requested per row because the response carries no clinical content.

## Limitations

* Encounters that existed before V043 appear only after their next command: a backfill would have to decrypt every case, so none is provided.
* Worklist reads are not written to an access-audit trail yet. List access to patient identifiers should be audited; this needs the audit pattern decided for list reads.
* Ordering is by `encounter_id` for stable paging; sort by start time is left to the client within a page.
