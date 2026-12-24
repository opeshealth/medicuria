# 9. Admission, ward round, medicines, handover and discharge

**Who:** doctor (admission, round, orders, discharge), nurse (care), ward manager (beds and assignments), cashier (end of the stay).

```mermaid
flowchart TD
  A[Doctor requests admission] --> B[Waiting for a bed] --> C[Patient placed in a bed]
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

1. **Admission.** The doctor requests it from the visit. **Admissions**, `/workforce/admissions/admission-assessment`, lists who waits for a bed. The nurse or ward manager places the patient from the **Bed board**, `/workforce/admissions/bed-board`.
2. **Ward round**, `/workforce/admissions/ward-round`: the doctor writes the round and signs new orders. The nurse carries them out from **Doctor's orders**, `/workforce/nurse?view=orders`.
3. **Vital signs**, `/workforce/nurse?view=vitals`.
4. **Medication round**, `/workforce/medication-administration/medication-administration-record`: check the patient, then record each dose as given, refused or held, with the reason. As-needed doses are recorded here too.
5. **Handover**, `/workforce/nursing/shift-handover`: write the situation, name the colleague and send. The colleague accepts.
6. **Transfer** to another ward: `/workforce/wards/views/transfers`.
7. **Discharge.** The doctor plans and signs it. **Discharges**, `/workforce/wards/views/discharges`, shows who waits for the cashier. When the bill is settled the ward ends the stay.
8. The bed is cleaned, then offered again.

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
| Waiting for the cashier | The patient pays, or the hospital director or finance manager releases the patient. An urgent transfer goes on with a reason. |
| Discharge signed too early | While the patient is still in the bed, "Cancel discharge" with a reason opens the visit again. |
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
| `workflowRules.discharge.payment_before_bed_release` | on |
| `discharge_waits_for_unpriced_services` | 1 (yes) |
| `bed_day_census_hour`, `bed_day_minimum_one` | 0 (midnight), 1 (yes) |

## Not built

- Live readings from bedside monitors.

## For developers

`services/clinical-core/src/main/java/org/medicuria/facility`, `services/clinical-core/src/main/java/org/medicuria/doseadministration`, `services/clinical-core/src/main/java/org/medicuria/nursing`.
