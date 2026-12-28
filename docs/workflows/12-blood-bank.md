# 12. Blood bank

**Who:** blood bank scientist, doctor (request), nurses (transfusion).

```mermaid
flowchart TD
  A[Donor accepted] --> B[Unit collected] --> C[Quarantine and tests] --> D[Stock]
  E[Doctor requests blood] --> F[Group and cross-match, second person] --> G[Unit reserved]
  D --> G
  G --> H{Paid, admitted or emergency?} --> I[Issued to the ward]
  I --> J[Two people check at the bedside] --> K[Transfusion observed]
  K -->|Reaction| L[Stop, tell the doctor, investigate]
  E -->|Life in danger| M[Emergency release signed by a doctor] --> I
```

## Steps

1. **Donors and collection**, `/workforce/blood-bank/donors-and-collection`: record the donor, eligibility and the bag.
2. **Unit intake and screening**, `/workforce/blood-bank/blood-unit-intake-and-screening`: record the tests, then release the unit to stock.
3. **Blood unit inventory**, `/workforce/blood-bank/blood-unit-inventory`.
4. **Blood requests**, `/workforce/blood-bank/blood-requests`: the doctor asks; the blood bank answers.
5. **Compatibility and reservation**, `/workforce/blood-bank/compatibility-and-reservation`: record group and cross-match, second check, reserve the unit.
6. **Issue and return**, `/workforce/blood-bank/blood-unit-issue-and-return`: hand the unit to the ward, or take it back unused.
7. At the bed, two people check the patient, the unit and the order. Record observations before, during and after.
8. A reaction: stop, then report it on **Transfusion reactions**, `/workforce/blood-bank/transfusion-reactions`.
9. **Discard register**, `/workforce/blood-bank/discard-register`: each discarded unit with its reason. The system does not ask for a witness.

## What the system does by itself

- Keeps a unit in quarantine until its tests are recorded and checked.
- Warns before a unit expires and frees a reservation that is too old.
- Tells the doctor about a reaction.
- Lists emergency releases that wait for a review.

## What stops it, and how to go on

| What you see | How to go on |
| --- | --- |
| Group or cross-match waits | Another person checks it. |
| Life in danger, no cross-match | A doctor signs the emergency release with a reason. Another person reviews it afterwards. |
| Not paid | The cashier, or an exception. See [Paying before service](08-paying-before-service.md). |
| The bedside check does not match | Stop. Do not transfuse. Call the blood bank. |

## Settings

| Setting | Default |
| --- | --- |
| `blood_lab_one_person_allowed` | 0 (no) |
| `blood_reservation_hold_hours` | 24 |
| `blood_expiry_warning_days` | 7 |
| `blood_screening_tests_required` | HIV, hepatitis B, hepatitis C, syphilis |
| `blood_request_consent_required` | off |
| `transfusions_wait_for_payment` | 1 (yes) |

## Not built

- Exchange of units with a national blood service.

## For developers

`services/operations-core/src/main/java/org/medicuria/operations/blood`, `apps/web/components/blood-bank`.
