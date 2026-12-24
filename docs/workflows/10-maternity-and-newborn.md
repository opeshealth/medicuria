# 10. Maternity and newborn

**Who:** midwives and nurses (they use the Nurse job), ward manager, doctor.

```mermaid
flowchart TD
  A[Register the pregnancy] --> B[Antenatal visits] --> C[Labour starts]
  C --> D[Labour readings]
  D -->|Warning| E[Doctor told]
  E --> F{Caesarean?}
  F -->|Yes| G[Theatre]
  F -->|No| H[Birth recorded]
  D --> H
  G --> H
  H --> I[Newborn record, tag checked]
  H --> J[Checks after birth]
  I --> K[Vaccines and growth]
```

## Steps

These pages are not in the side menu. Open them from "All my pages" in the account menu. The ward manager may read them; nurses and doctors write.

1. **Antenatal care**, `/workforce/wards/maternity?view=anc`: register the pregnancy, then record each visit.
2. **Labour ward**, `/workforce/wards/maternity?view=labour`: start the labour and record the readings. They draw the labour chart.
3. A caesarean: ask for it on the labour page. The doctor and theatre see the request. Call theatre by telephone too. When the call is withdrawn, theatre is told and its waiting request closes; an operation already booked must be cancelled by theatre.
4. **Births and newborns**, `/workforce/wards/maternity?view=births`: record the birth, its real time, the blood loss and the placenta. For more than one baby, record each.
5. Check the tag of mother and baby, then confirm the baby's record number.
6. Record the checks after birth for the mother and the baby.
7. **Newborn records**, `/workforce/wards/views/newborn`. Vaccines and growth are kept in the child's record.

A labour that does not end with a birth here is closed with its reason: not in labour, sent to another hospital, left, died before delivery, or opened by mistake.

## What the system does by itself

- Marks a labour reading, a blood pressure or a blood loss outside the limits, and tells the doctor.
- Creates the baby's patient record, linked to the mother.
- Treats the newborn of an admitted mother before payment.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Theatre has not confirmed | Telephone theatre. |
| A birth detail is wrong | Correct it with a reason; the earlier value stays on file. |
| Vaccines still to give are not listed | An administrator enters the vaccine calendar in the settings. |

## Settings

| Setting | Default |
| --- | --- |
| `maternity.partograph.fetal_heart_low`, `maternity.partograph.fetal_heart_high` | 110, 160 |
| `maternity.partograph.max_contractions_per_10_min` | 5 |
| `maternity.birth.blood_loss_alert_ml` | 500 |
| `maternity.pressure.systolic_low`, `maternity.pressure.systolic_high`, `maternity.pressure.diastolic_high` | 80, 140, 90 |
| `maternity.newborn.confirm_single_person_allowed` | on |
| `maternity.vaccine_calendar` | empty |

The limits are starting values. The hospital's clinical lead confirms them.

## Not built

- Growth reference curves for children.
- Live fetal monitor readings.

## For developers

`apps/web/components/wards-maternity`, `services/clinical-core`.
