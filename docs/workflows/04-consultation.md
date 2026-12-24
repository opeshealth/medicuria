# 4. Consultation

**Who:** doctor, specialist doctor, surgeon.

```mermaid
flowchart TD
  A[Patient queue] --> B[Call the patient]
  B --> C[History, examination, diagnosis]
  C --> D{Tests needed?}
  D -->|Yes| E[Request laboratory or imaging]
  E --> F[Patient pays, is tested, comes back] --> C
  D -->|No| G[Prescription, documents, follow-up]
  G --> H[Sign and finish]
  H --> I[Home, admission or referral]
```

## Steps

1. **Patient queue**, `/workforce/triage/triage-queue`: call the patient. The consultation opens on one page with its steps.
2. Read the triage card, the allergies and the earlier visits. Write the history, the examination and the diagnosis.
3. Request tests or scans. The patient may leave the room and come back with results; the visit stays open.
4. Write the prescription. See [Prescription and pharmacy](07-prescription-payment-and-pharmacy.md).
5. Give a certificate, a referral letter or a follow-up date when needed. Referrals: `/workforce/referrals/referral-worklist`.
6. A notifiable disease: "Report disease" on the same page.
7. Press "Sign and finish", read the checks, then finish.

To continue an open consultation: **Consultations**, `/workforce/clinical-notes/clinical-workspace`. New results: **Results inbox**, `/workforce/laboratory/critical-result-acknowledgement`.

## What the system does by itself

- Saves the note while the doctor types. A signed note no longer changes; it can be amended.
- Checks allergies, interactions and doses on a prescription.
- Sends signed orders to the laboratory, imaging and the pharmacy.
- Shows a patient who comes back with results in the queue again.
- Proposes a follow-up when the patient returns within the days set.
- Frees a patient held by a consultation that was never finished.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Allergies were not read | Open the allergies and confirm, then sign. |
| Weight, allergies or another input is not known | The doctor may go on after reading the warning. |
| A critical result is waiting | Open **Results inbox**, read the result, tick that you read it back, and acknowledge it. It does not stop the end of the visit. |
| Another doctor has the patient open | Take over the ticket if you now treat the patient. |
| The patient is recorded as deceased | New visits and orders are refused. Late notes can still be written. |
| No list of notifiable diseases | The medical director approves it first. |

The doctor signs alone. No second person is asked by default.

## Settings

| Setting | Default |
| --- | --- |
| `workflowRules.note.second_review_required` | off |
| `workflowRules.note.registration_before_signing` | off |
| `workflowRules.prescription.allergies_read_before_signing` | on |
| `workflowRules.prescription.unknown_inputs_doctor_may_proceed` | on |
| `m03.consultation.openTicketHours` | 24 |
| `m03.consultation.closeVisitAtFinish` | off |
| `m03.consultation.followUpDays` | 15 |
| `m03.doctorHome.orderLookback` | 30 days |

## Not built

- Consultation by video.
- Sending a signed document to the patient electronically. Print it and hand it over.

## For developers

`apps/web/components/consultation`, `services/clinical-core/src/main/java/org/medicuria/longitudinal`, `services/clinical-core/src/main/java/org/medicuria/medication`.
