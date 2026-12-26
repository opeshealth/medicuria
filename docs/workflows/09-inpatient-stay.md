# 9. Admission, ward round, medicines, handover and discharge

**Who:** doctor (admission, round, orders, discharge), nurse (care), ward manager (beds and assignments), receptionist (may give a bed), cashier (end of the stay).

```mermaid
flowchart TD
  A[Doctor requests admission] --> B[Waiting for a bed] --> R[Bed reserved] --> C[Patient placed in the bed]
  C --> D[Ward round and orders]
  D --> E[Vital signs]
  D --> F[Medication round]
  E --> G[Shift handover]
  F --> G
  G --> D
  D --> H[Discharge signed] --> I{Bill settled or released?}
  I -->|No| J[Cashier] --> I
  I -->|Yes| K[Bed freed] --> L[Bed cleaned]
```

## Steps

1. **Admission.** The doctor requests it from the visit. **Admissions**, `/workforce/admissions/admission-assessment`, lists who waits for a bed. A bed is given as written [below](#giving-a-bed).
2. **Ward round**, `/workforce/admissions/ward-round`: the doctor writes the round and signs new orders. The nurse carries them out from **Doctor's orders**, `/workforce/nurse?view=orders`.
3. **Vital signs**, `/workforce/nurse?view=vitals`.
4. **Medication round**, `/workforce/medication-administration/medication-administration-record`: check the patient, then record each dose as given, refused or held, with the reason. As-needed doses are recorded here too.
5. **Handover**, `/workforce/nursing/shift-handover`: write the situation, name the colleague and send. The colleague accepts.
6. **Transfer** to another ward: `/workforce/wards/views/transfers`.
7. **Discharge.** The doctor signs it on **Inpatients**, `/workforce/admissions/encounter-overview`: "Sign discharge", with the condition, the summary and the follow-up. **Discharges**, `/workforce/wards/views/discharges`, shows who waits for authorisation and who waits for the cashier. The ward manager or a doctor authorises it. The bed is freed when the bill is settled.
8. The bed is cleaned, then offered again.

### Giving a bed

A doctor, a specialist doctor, the ward manager or a receptionist gives the bed. A nurse cannot: call one of them.

1. On **Admissions**, find the patient under "Waiting for a bed" and press "Give a bed". The **Bed board**, `/workforce/admissions/bed-board`, opens.
2. Choose a free, clean bed. Check the patient and the stay.
3. **Today:** press "Reserve this bed for the admission". Then press "Place the patient in this bed".
4. **From the next release:** press "Place the patient in this bed" once. It reserves the bed and places the patient. "Reserve this bed for the admission" stays, for a patient who comes later.

On **Inpatients** a doctor presses "Admit to this bed" once, today as well.

### Leaving without payment

- **By day:** the hospital director or the finance manager opens "Discharges waiting for payment" and presses "Release without payment", with the reason.
- **At night, 20:00 to 07:00 by default:** the ward presses "Night release: free the bed" and writes the reason. The patient still owes the money. Finance sees these patients the next morning, and can print "Patients who left unpaid at night".
- **Urgent transfer to another hospital:** record "Sent to another hospital" in the patient's record, then "Urgent transfer: free the bed" with the reason, at any hour.
- **Left without telling anyone:** the bed is freed when this is confirmed. The debt stays.
- **Billing does not answer:** write the reason and free the bed.

A death never waits for the cashier. See [Death and mortuary](13-death-and-mortuary.md).

A stay ends as: discharged, left against advice, deceased, admission cancelled, left without telling anyone, or transferred to another hospital.

## What the system does by itself

- Makes the doses of a signed order at the hospital's round times.
- Marks late vital signs, late tasks and late doses.
- Warns the doctor when a value is outside the limits, and when a dose was not given.
- Charges the bed days and the doctor's round.
- Warns when a patient needs isolation.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| The dose is too late | The doctor gives one new time. If it was already given, enter the real time. |
| The dose was not scanned | A second person confirms. A controlled medicine always needs a witness. |
| "Signed, no times yet" | The frequency has no round time. The doctor gives the times. |
| "This is not the bed proposed for this admission" | Reserve this bed first, then place the patient. If another bed is already reserved, use that one. |
| "A bed is already reserved for this admission." | Place the patient in the reserved bed. |
| "This bed is not cleaned yet" | Mark it clean once it is ready. |
| "You are not named for this ward" | Ask the ward manager, or a person who works on this ward. |
| No responsible clinician | Use "Assign responsible clinician", then plan the discharge. |
| Waiting for the cashier | The patient pays, or see [Leaving without payment](#leaving-without-payment). |
| "The ward releases an unpaid patient only at night…" | It is outside the hours set. The cashier, the hospital director or the finance manager does it now. |
| Discharge signed too early | While the patient is still in the bed, the doctor uses "Cancel the discharge" with a reason. Medicines that were stopped must be prescribed again. |
| The handover is not accepted | Nothing is handed over until the colleague accepts. Send it to another colleague. |

## Settings

| Setting | Default |
| --- | --- |
| `workflowRules.admission.consent_required`, `workflowRules.admission.ward_grant_required` | off |
| `workflowRules.encounter.admission_second_person`, `workflowRules.encounter.transfer_second_person`, `workflowRules.encounter.outcome_second_person` | off |
| `medication.roundTimes.onceDaily` | 08:00 |
| `medication.roundTimes.twiceDaily` | 08:00, 20:00 |
| `medication.roundTimes.threeTimesDaily` | 06:00, 14:00, 22:00 |
| `medication.roundTimes.fourTimesDaily` | 00:00, 06:00, 12:00, 18:00 |
| `medication.roundTimes.daysAhead` | 14 |
| `workflowRules.medication.manual_dose_second_person` | on |
| `workflowRules.medication.high_alert_second_check` | off |
| `medication.review_after_hours` | 72 |
| `m04.wards.roundHours` | 4 |
| `m04.wards.cleanBeforeReuse`, `m04.wards.isolationWarning` | on |
| `workflowRules.nursing.handover_without_verified_shift` | on |
| `workflowRules.nursing.task_without_verified_shift` | on |
| `workflowRules.discharge.payment_before_bed_release` | on |
| `discharge_waits_for_unpriced_services` | 1 (yes) |
| `discharge_release_jobs` | hospital director, finance manager |
| `discharge_night_release` | 1 (yes) |
| `discharge_night_release_from_hour`, `discharge_night_release_until_hour` | 20, 7 |
| `finance_lists_night_releases` | 1 (yes) |
| `discharge_accepts_unverified_transfer` | 1 (yes) |
| `bed_day_census_hour`, `bed_day_minimum_one` | 0 (midnight), 1 (yes) |

## Not built

- Live readings from bedside monitors.

## For developers

`services/clinical-core/src/main/java/org/medicuria/facility`, `services/clinical-core/src/main/java/org/medicuria/doseadministration`, `services/clinical-core/src/main/java/org/medicuria/nursing`.
